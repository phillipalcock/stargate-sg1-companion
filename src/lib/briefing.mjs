// Before You Watch briefing builder for The Stargate SG-1 Companion.
//
// One briefing per episode (and the 1994 film), rendered above the plot
// on the episode page and at the top of the download sheet. Components:
// the cold open, what you need to know, one to watch, going-in
// motivations, and the music.
//
// Spoiler discipline (standing rules, do not relax):
//  - The catch-up is built ONLY from prior episodes' summaries, prior
//    arc chapters and first/last appearance data. Nothing from this
//    episode's own plot is used there, and nothing from later episodes
//    is used anywhere in the briefing.
//  - One to watch states importance only (appearance counts), never
//    outcomes, deaths, turns or reveals.
//  - Motivations come only from the episode's own summary (its premise)
//    and the first plot chunk (early setup), and only where a sentence
//    in that text actually states a want, an order or a mission.
//  - The briefing never names or hints at the episode's Crisis. No
//    crisis data is read here at all.
//  - Music credits and cues appear only where a source documents them
//    (src/data/music.json); everything else gets the series default
//    line, which is itself sourced on the Music page.
//
// Used by: src/components/EpisodeView.astro (web section),
// scripts/generate-downloads.mjs (study sheets) and
// scripts/validate.mjs (build-time coverage check).

import { cleanPromptText, splitSentences, NAME_ALIASES } from './prompts.mjs';
import musicData from '../data/music.json' with { type: 'json' };
import movieData from '../data/movie.json' with { type: 'json' };

export const musicSeries = musicData.series;
export const musicEpisodeNotes = musicData.episodes;
export const musicDefaultLine = musicData.defaultLine;

function slugifyName(name) {
  return String(name || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Build the series-wide context the catch-up and one-to-watch
 *  components need, from the raw export JSON. Call once per build. */
export function buildBriefingContext(exp) {
  const episodes = [...(exp.episodes || [])].sort((a, b) => a.season - b.season || a.number - b.number);
  const order = ['MOVIE', ...episodes.map((e) => e.code)];
  const idx = new Map(order.map((c, i) => [c, i]));
  const byCode = new Map();
  const movie = { code: 'MOVIE', title: 'Stargate (1994 film)', summary: '' };
  try {
    // The film summary is filled in by callers that have it; the export
    // does not carry the film. EpisodeView and the downloads script
    // patch it in via setMovieSummary below.
  } catch { /* no-op */ }
  byCode.set('MOVIE', movie);
  for (const e of episodes) {
    byCode.set(e.code, { code: e.code, title: e.title, season: e.season, number: e.number, summary: e.summary || e.wikiSynopsis || '' });
  }
  const libById = new Map((exp.library || []).map((l) => [String(l.id), l]));
  const appearancesBySlug = new Map();
  const firstBySlug = new Map();
  const nameBySlug = new Map();
  for (const l of exp.library || []) {
    nameBySlug.set(l.slug, l.name);
    if (l.firstEpisode) firstBySlug.set(l.slug, l.firstEpisode);
  }
  const arcsByCode = new Map();
  const codesByArc = new Map();
  for (const link of exp.episodeLibraryLinks || []) {
    const lib = libById.get(String(link.libraryId));
    if (!lib) continue;
    if (lib.category === 'character') {
      if (!appearancesBySlug.has(lib.slug)) appearancesBySlug.set(lib.slug, []);
      appearancesBySlug.get(lib.slug).push(link.episodeCode);
    } else if (lib.category === 'arc') {
      if (!arcsByCode.has(link.episodeCode)) arcsByCode.set(link.episodeCode, []);
      arcsByCode.get(link.episodeCode).push(lib.name);
      if (!codesByArc.has(lib.name)) codesByArc.set(lib.name, []);
      codesByArc.get(lib.name).push(link.episodeCode);
    }
  }
  const byIdx = (a, b) => (idx.get(a) ?? 9999) - (idx.get(b) ?? 9999);
  for (const list of appearancesBySlug.values()) list.sort(byIdx);
  for (const list of codesByArc.values()) list.sort(byIdx);
  return { order, idx, byCode, appearancesBySlug, firstBySlug, nameBySlug, arcsByCode, codesByArc };
}

/** The export has no film entry; callers that know the film summary
 *  register it so S01E01's catch-up can quote it. */
export function setMovieSummary(ctx, summary) {
  const m = ctx.byCode.get('MOVIE');
  if (m) m.summary = summary || '';
}

function resolveSlug(name) {
  return NAME_ALIASES[name] || slugifyName(name);
}

// People the 1994 film introduces. On S01E01 they are not first
// appearances, whatever the series appearance data says.
const FILM_SLUGS = new Set(
  [...(movieData.characters || []), ...(movieData.cast || []).map((c) => c.character)].map((n) => resolveSlug(n))
);

// Hand-set opening paragraph offsets. S01E01's plot text opens with a
// recap paragraph of the film; the episode's actual opening scene
// (the mothballed base and the poker game) starts at paragraph 1.
const OPENING_START = { S01E01: 1 };

function trimWords(text, maxWords) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return String(text || '').trim();
  return words.slice(0, maxWords).join(' ') + '...';
}

function nameAppears(text, name) {
  const tokens = String(name || '').split(/\s+/).filter((t) => t.length >= 4);
  if (!tokens.length) return false;
  const hay = String(text || '');
  if (hay.includes(name)) return true;
  return tokens.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hay));
}

const VOLITION = /\b(wants|wanted|hopes|hoped|plans|planned|intends|intended|seeks|sought|tries|tried|trying|determined|refuses|refused|must|needs|needed|orders|ordered|is sent|are sent|sent to|travels to|goes to|sets out|set out|mission|sworn|promised|decides|decided|asks|asked|agrees|agreed|volunteers|volunteered)\b/i;

const CORE_FACES = new Set([
  "Jack O'Neill", 'Daniel Jackson', 'Samantha Carter', "Teal'c",
  'George Hammond', 'Jonas Quinn', 'Cameron Mitchell', 'Vala Mal Doran', 'Hank Landry',
]);
const NEVER_FLAG = new Set(['Walter Harriman']);

/**
 * input: assemblePromptInput-shaped object plus
 *   { rating, season, number, seasonTotal, guestNames: string[] }
 * ctx: buildBriefingContext(exp)
 * Returns { coldOpen, catchUp, oneToWatch, motivations, music }.
 */
export function buildBriefing(input, ctx) {
  const code = input.code;
  const myIdx = ctx.idx.get(code) ?? 0;
  const paras = input.plotParagraphs || [];
  const openStart = OPENING_START[code] || 0;
  const openingParas = paras.slice(openStart, openStart + (openStart ? 3 : 2));
  const openingText = openingParas.join(' ');
  const summary = input.summary || '';

  // ---------- 1. Cold open ----------
  let happening = '';
  {
    const sentences = [];
    for (const p of openingParas) for (const s of splitSentences(p)) sentences.push(s);
    let words = 0;
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i];
      const n = s.split(/\s+/).length;
      if (i > 0 && (words >= 55 || words + n > 110)) break;
      happening = happening ? `${happening} ${s}` : s;
      words += n;
      if (i >= 2) break;
    }
    // Drop a trailing fragment that ends on an abbreviation ("...Dr.")
    // left over from sentence splitting.
    happening = happening.replace(/\s+(?:In the present day, )?(?:Dr|Mr|Mrs|Ms|Col|Capt|Lt|Gen|Sgt|Prof)\.$/, '');
    happening = cleanPromptText(happening);
  }
  const castNames = [...(input.characters || []).map((c) => c.name), ...(input.guestNames || [])];
  // A cast entry named like a race or a device ("Jaffa") is not a
  // person to introduce, however the cast list words it.
  const notPeople = new Set([
    ...(input.races || []).map((r) => r.name),
    ...(input.technology || []),
  ]);
  const people = [];
  const seenPeople = new Set();
  for (const name of castNames) {
    if (people.length >= 4) break;
    if (notPeople.has(name)) continue;
    const slug = resolveSlug(name);
    if (seenPeople.has(slug)) continue;
    if (!nameAppears(openingText, name)) continue;
    seenPeople.add(slug);
    const apps = ctx.appearancesBySlug.get(slug) || [];
    const before = apps.filter((c) => (ctx.idx.get(c) ?? 9999) < myIdx).length;
    const first = ctx.firstBySlug.get(slug);
    let note = '';
    if (code === 'MOVIE') note = 'Introduced here, before the series.';
    else if (code === 'S01E01' && FILM_SLUGS.has(slug)) note = 'Introduced in the 1994 film; the series picks them up here.';
    else if (first === code || (apps.length && apps[0] === code)) note = 'A first appearance: this episode introduces them.';
    else if (before >= 10) note = `A familiar face by now, in ${before} episodes before this one.`;
    else if (first && ctx.byCode.get(first)) note = `First seen in ${first}: ${ctx.byCode.get(first).title}.`;
    people.push({ name: ctx.nameBySlug.get(slug) || name, note });
  }
  const watchFor = [];
  {
    const firstTimer = (input.characters || []).find((c) => {
      const slug = resolveSlug(c.name);
      return ctx.firstBySlug.get(slug) === code || (ctx.appearancesBySlug.get(slug) || [])[0] === code;
    });
    if (firstTimer && code !== 'MOVIE') {
      watchFor.push(`A first appearance: watch for ${firstTimer.name}. What kind of person are they?`);
    }
    const planet = (input.planets || []).map((p) => p.name).find((n) => n !== 'Earth' && nameAppears(openingText, n));
    if (planet) watchFor.push(`The opening puts ${planet} in front of you. What is happening there, and why now?`);
    const race = (input.races || []).map((r) => r.name).find((n) => nameAppears(openingText, n));
    if (race) watchFor.push(`The ${race} are in this from the start. What do they want?`);
    const tech = (input.technology || []).find((n) => nameAppears(openingText, n));
    if (tech && watchFor.length < 3) watchFor.push(`Watch the ${tech}: what does it do, and who controls it?`);
    if (!watchFor.length && /discover|unearthed|found|dig\b/i.test(openingText)) {
      watchFor.push('What has been found in this opening, and what does it mean?');
    }
    if (!watchFor.length) watchFor.push('What has gone wrong in this opening, and who is going to have to deal with it?');
  }
  const coldOpen = { happening, people, watchFor: watchFor.slice(0, 3) };

  // ---------- 2. What you need to know ----------
  const catchUp = { opener: null, items: [] };
  if (code === 'MOVIE') {
    catchUp.opener = 'Nothing comes before this film. It is where the whole story starts, and the series builds on everything it sets up.';
  } else {
    const prevCode = ctx.order[myIdx - 1];
    const prev = ctx.byCode.get(prevCode);
    const isOpener = input.number === 1 && input.season > 1;
    if (code === 'S01E01') catchUp.opener = 'The series starts here. Only the 1994 film comes before this episode, and its story is the ground this episode stands on.';
    else if (isOpener) catchUp.opener = `Season ${input.season} starts here. This is where the story had reached by the end of Season ${input.season - 1}.`;
    if (prev) {
      catchUp.items.push({
        label: prevCode === 'MOVIE' ? 'Before the series: the film' : 'Last time',
        text: prevCode === 'MOVIE'
          ? `${prev.title}. ${cleanPromptText(prev.summary)}`
          : `${prevCode}: ${prev.title}. ${cleanPromptText(prev.summary)}`,
        link: prevCode === 'MOVIE' ? '/movie/' : null,
      });
    }
    if (isOpener) {
      const prevPrev = ctx.byCode.get(ctx.order[myIdx - 2]);
      if (prevPrev && prevPrev.code !== 'MOVIE') {
        catchUp.items.push({
          label: 'And the episode before that',
          text: `${prevPrev.code}: ${prevPrev.title}. ${cleanPromptText(prevPrev.summary)}`,
          link: null,
        });
      }
    }
    // Returning faces: in this episode, absent from the previous one,
    // with a real history behind them.
    const prevApps = new Set();
    if (prevCode && prevCode !== 'MOVIE') {
      for (const [slug, apps] of ctx.appearancesBySlug) if (apps.includes(prevCode)) prevApps.add(slug);
    }
    const returning = [];
    for (const c of input.characters || []) {
      const slug = resolveSlug(c.name);
      const apps = ctx.appearancesBySlug.get(slug) || [];
      const before = apps.filter((a) => (ctx.idx.get(a) ?? 9999) < myIdx);
      if (before.length >= 2 && !prevApps.has(slug)) {
        returning.push({ name: c.name, last: before[before.length - 1], total: apps.length });
      }
    }
    returning.sort((a, b) => b.total - a.total);
    for (const r of returning.slice(0, 3)) {
      const lastEp = ctx.byCode.get(r.last);
      catchUp.items.push({
        label: 'Back again',
        text: `${r.name}, last seen in ${r.last}${lastEp ? `: ${lastEp.title}` : ''}.`,
        link: null,
      });
    }
    // Open threads: earlier chapters of this episode's arcs.
    for (const arc of (input.arcs || []).slice(0, 2)) {
      const chapters = (ctx.codesByArc.get(arc) || []).filter((c) => (ctx.idx.get(c) ?? 9999) < myIdx);
      if (!chapters.length) continue;
      const recent = chapters.slice(-2).map((c) => `${c}: ${ctx.byCode.get(c)?.title || c}`).join('; ');
      catchUp.items.push({
        label: 'Open thread',
        text: `${arc}. Earlier chapters: ${recent}.`,
        link: null,
      });
    }
  }

  // ---------- 3. One to watch ----------
  const watch = [];
  {
    const cands = [];
    for (const c of input.characters || []) {
      if (NEVER_FLAG.has(c.name)) continue;
      const slug = resolveSlug(c.name);
      const apps = ctx.appearancesBySlug.get(slug) || [];
      let future = apps.filter((a) => (ctx.idx.get(a) ?? 0) > myIdx).length;
      let isFirst = ctx.firstBySlug.get(slug) === code || apps[0] === code;
      if (code === 'MOVIE') { future = apps.length; isFirst = true; }
      if (code === 'S01E01' && FILM_SLUGS.has(slug)) isFirst = false;
      if (!apps.length) continue;
      const eligible = (isFirst && future >= 3) || (!CORE_FACES.has(c.name) && future >= 12) || (code === 'S01E01' && FILM_SLUGS.has(slug) && future >= 12);
      if (eligible) cands.push({ name: c.name, future, isFirst, core: CORE_FACES.has(c.name) });
    }
    cands.sort((a, b) => b.future - a.future);
    for (const c of cands.slice(0, 3)) {
      watch.push({
        name: c.name,
        line: code === 'MOVIE'
          ? `One to watch for the series: ${c.name} appears in ${c.future} episodes of SG-1 after this film.`
          : c.isFirst
            ? `First appearance. One to watch: ${c.name} is in ${c.future} more episodes after this one.`
            : c.core
              ? `One to watch: ${c.name} is in ${c.future} more episodes after this one.`
              : `One to watch: ${c.name} keeps coming back, in ${c.future} more episodes after this one.`,
      });
    }
  }
  let stakes = '';
  {
    const bits = [];
    const rating = input.rating || 0;
    if (code === 'MOVIE') {
      bits.push('The film that started it all: it took 196.6 million dollars worldwide on a 55 million dollar budget, and launched a ten season television series (Wikipedia figures, via the film\'s trivia).');
    } else {
      if (rating >= 8.5) bits.push(`Rated ${rating} out of 10 on TVMaze, one of the highest rated episodes of the whole series.`);
      else if (rating >= 8.0) bits.push(`Rated ${rating} out of 10 on TVMaze, a strong score.`);
      else if (rating > 0) bits.push(`Rated ${rating} out of 10 on TVMaze.`);
      if (input.number === 1 && input.season > 1) bits.push(`It opens Season ${input.season}.`);
      if (input.seasonTotal && input.number === input.seasonTotal && input.seasonTotal > 1) bits.push(`It is the Season ${input.season} finale.`);
      if (!bits.length) bits.push(`Season ${input.season}, episode ${input.number} of ${input.seasonTotal || '?'}.`);
    }
    stakes = bits.join(' ');
  }
  // Arc names are titles, not people: they travel separately so the
  // callers never run actor annotation over them (an arc called
  // "Daniel and Sha're" must not pick up an actor bracket).
  const arcsLine = code !== 'MOVIE' && (input.arcs || []).length
    ? `Story arcs: ${(input.arcs || []).join('; ')}.`
    : '';
  const oneToWatch = { watch, stakes, arcsLine };

  // ---------- 4. Motivations (going in) ----------
  const motivations = [];
  {
    const pool = [];
    // Reject relative-clause fragments ("Daniel Jackson, to which he
    // responds...") produced when a summary or the sentence splitter
    // cuts a sentence at an abbreviation.
    const isFragment = (s) => /^[^.!?]{0,44},\s+(to which|which|whom|who)\b/.test(s) || s.split(/\s+/).length < 6;
    for (const s of splitSentences(summary)) if (!isFragment(s)) pool.push(s);
    for (const p of paras.slice(0, 4)) for (const s of splitSentences(p)) if (!isFragment(s)) pool.push(s);
    const used = new Set();
    const teamSentence = pool.find((s) => /\b(SG-1|the team)\b/.test(s) && VOLITION.test(s));
    if (teamSentence) {
      motivations.push({ who: 'The team', text: trimWords(cleanPromptText(teamSentence), 48) });
      used.add(teamSentence);
    }
    const allNames = (input.characters || []).map((c) => c.name);
    for (const c of input.characters || []) {
      if (motivations.length >= 4) break;
      // A sentence belongs to the first character it names: if another
      // character is named earlier in it, it is their beat, not this
      // one's. This keeps attributions honest (a sentence about Vala
      // arranging a party is not Daniel's motivation).
      const hit = pool.find((s) => {
        if (used.has(s) || !VOLITION.test(s) || !nameAppears(s, c.name)) return false;
        const firstNamed = allNames
          .map((n) => ({ n, pos: s.indexOf(n) }))
          .filter((x) => x.pos >= 0)
          .sort((a, b) => a.pos - b.pos)[0];
        return !(firstNamed && firstNamed.n !== c.name);
      });
      if (hit) {
        motivations.push({ who: c.name, text: trimWords(cleanPromptText(hit), 48) });
        used.add(hit);
      }
    }
  }

  // ---------- 5. The music ----------
  const mEntry = musicData.episodes[code] || null;
  const music = mEntry
    ? { credit: mEntry.credit || null, notes: mEntry.notes || [], source: mEntry.source || null, defaultLine: null }
    : { credit: null, notes: [], source: null, defaultLine: musicData.defaultLine };

  return { coldOpen, catchUp, oneToWatch, motivations, music };
}
