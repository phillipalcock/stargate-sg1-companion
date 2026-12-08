// Generates the downloadable Markdown study sheets for The Stargate SG-1 Companion.
//
// Outputs (into public/, which Astro copies into the build):
//   public/downloads/episodes/<CODE>.md   one self contained study sheet per episode (213)
//   public/downloads/seasons/season-NN.md one combined pack per season (10)
//
// Sources: data/stargate-sg1-companion-export.json (summary, plot, guest cast,
// quotes, trivia), src/content/episodes/*.md frontmatter (characters, planets,
// races, technology, arcs) and src/data/questions.json (study questions).
// Wired into the build: npm run build runs this script first.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAiPrompts, assemblePromptInput, cleanPlotParagraphs } from '../src/lib/prompts.mjs';
import { buildExplainedPlot } from '../src/lib/explained.mjs';
import { computeTimings, fmtClock } from '../src/lib/timings.mjs';
import { buildActorForms, annotateActors, annotateActorsGroup, speakerWithActor } from '../src/lib/actors.mjs';
import { tagEpisode } from '../src/lib/sidelines.mjs';
import { pickCrisis } from '../src/lib/crisis.mjs';
import { buildBackstoryInserts } from '../src/lib/backstory.mjs';
import { buildBriefingContext, buildBriefing, setMovieSummary } from '../src/lib/briefing.mjs';
import { deriveMajorEvents, parseDeaths } from '../src/lib/events.mjs';
import { deriveMajorLines } from '../src/lib/majorlines.mjs';
import sidelinesData from '../src/data/sidelines.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const transcripts = JSON.parse(readFileSync(path.join(root, 'src/data/transcripts.json'), 'utf8'));
const timingOverrides = new Map();
{
  const tdir = path.join(root, 'src', 'data', 'timings');
  if (existsSync(tdir)) {
    for (const name of readdirSync(tdir)) {
      if (!/^S\d{2}E\d{2}\.json$/.test(name)) continue;
      timingOverrides.set(name.replace('.json', ''), JSON.parse(readFileSync(path.join(tdir, name), 'utf8')));
    }
  }
}
const momentsByCode = new Map();
{
  const mdir = path.join(root, 'src', 'data', 'moments');
  if (existsSync(mdir)) {
    for (const name of readdirSync(mdir)) {
      if (!name.endsWith('.json')) continue;
      const m = JSON.parse(readFileSync(path.join(mdir, name), 'utf8'));
      if (m.code) momentsByCode.set(m.code, m);
    }
  }
}
const goauldByCode = new Map();
{
  const gdir = path.join(root, 'src', 'data', 'goauld');
  if (existsSync(gdir)) {
    for (const name of readdirSync(gdir)) {
      if (!name.endsWith('.json')) continue;
      const g = JSON.parse(readFileSync(path.join(gdir, name), 'utf8'));
      if (g.code) goauldByCode.set(g.code, g);
    }
  }
}
const referencesByCode = new Map();
{
  const rdir = path.join(root, 'src', 'data', 'references');
  if (existsSync(rdir)) {
    for (const name of readdirSync(rdir)) {
      if (!name.endsWith('.json')) continue;
      const r = JSON.parse(readFileSync(path.join(rdir, name), 'utf8'));
      if (r.code) referencesByCode.set(r.code, r);
    }
  }
}
// Reverse callback lookup: laterCode -> [{ fromCode, cb }], so the later
// episode's sheet can carry the "You have seen this before" note from the
// same record that puts "This comes back" on the earlier episode.
const incomingByCode = new Map();
for (const [fromCode, r] of referencesByCode) {
  for (const cb of r.callbacks || []) {
    if (!incomingByCode.has(cb.laterCode)) incomingByCode.set(cb.laterCode, []);
    incomingByCode.get(cb.laterCode).push({ fromCode, cb });
  }
}
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatDate(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

// Minimal frontmatter reader for the generated episode content files.
// Values are JSON shaped (quoted strings, numbers, booleans, string arrays).
function parseFrontmatter(file) {
  const text = readFileSync(file, 'utf8');
  const end = text.indexOf('\n---', 3);
  const block = text.slice(3, end).trim();
  const data = {};
  for (const line of block.split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const raw = line.slice(idx + 1).trim();
    try {
      data[key] = JSON.parse(raw);
    } catch {
      data[key] = raw;
    }
  }
  return data;
}

const exp = JSON.parse(readFileSync(path.join(root, 'data', 'stargate-sg1-companion-export.json'), 'utf8'));
const questions = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'questions.json'), 'utf8'));
const exportDate = formatDate((exp.site?.exportedAt || '').slice(0, 10));

const contentDir = path.join(root, 'src', 'content', 'episodes');
const frontmatterByCode = new Map();
for (const name of readdirSync(contentDir)) {
  if (!name.endsWith('.md') || name.startsWith('_')) continue;
  const fm = parseFrontmatter(path.join(contentDir, name));
  if (fm.code) frontmatterByCode.set(fm.code, fm);
}

// Library lookups for the AI recreation prompts (same builder as the site).
const libByName = new Map((exp.library || []).map((l) => [l.name, l]));
const libBySlug = new Map((exp.library || []).map((l) => [l.slug, l]));
const countsBySlug = new Map();
{
  const libDir = path.join(root, 'src', 'content', 'library');
  for (const name of readdirSync(libDir)) {
    if (!name.endsWith('.md')) continue;
    const fm = parseFrontmatter(path.join(libDir, name));
    if (fm.slug) countsBySlug.set(fm.slug, fm.episodeCount || 0);
  }
}

// Character deaths parsed once from the library pages' Fate statements
// (same rule as the site), plus an appearance count per library name,
// for the Major event and Major line markers in the sheets.
const deathsAll = (() => {
  const libDir = path.join(root, 'src', 'content', 'library');
  const entries = [];
  for (const name of readdirSync(libDir)) {
    if (!name.endsWith('.md')) continue;
    const file = path.join(libDir, name);
    const fm = parseFrontmatter(file);
    const text = readFileSync(file, 'utf8');
    const end = text.indexOf('\n---', 3);
    entries.push({ name: fm.name, category: fm.category, body: end === -1 ? '' : text.slice(end + 4) });
  }
  return parseDeaths(entries, exp.episodes.map((e) => ({ code: e.code, season: e.season, title: e.title })));
})();
const countsByName = new Map([...libByName.values()].map((l) => [l.name, countsBySlug.get(l.slug) || 0]));

const episodes = [...exp.episodes].sort((a, b) => a.season - b.season || a.number - b.number);

// Before You Watch briefing context (prior summaries, appearances, arcs).
const movieDataEarly = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'movie.json'), 'utf8'));
const briefingCtx = buildBriefingContext(exp);
setMovieSummary(briefingCtx, movieDataEarly.summary);
const seasonTotalsD = new Map();
for (const e of episodes) seasonTotalsD.set(e.season, (seasonTotalsD.get(e.season) || 0) + 1);

function listSection(heading, items) {
  if (!items || items.length === 0) return [];
  return [heading, '', ...items.map((i) => `- ${i}`), ''];
}

const libraryCharacters = (exp.library || []).filter((l) => l.category === 'character');
function episodeSheet(ep, level, standalone) {
  const fm = frontmatterByCode.get(ep.code) || {};
  const actorData = buildActorForms({
    guestCast: ep.guestCast || [],
    libraryCharacters,
    extraCast: ep.code === 'MOVIE' ? (fm.__movieCast || []) : [],
    priorityNames: fm.characters || [],
  });
  const sheetMoments = (momentsByCode.get(ep.code)?.moments || []).slice().sort((a, b) => (a.time || 0) - (b.time || 0));
  const crisisMoment = sheetMoments.find((m) => m.kind === 'crisis') || null;
  const seriesOrderD = ['MOVIE', ...exp.episodes.map((e) => e.code)];
  const backstoryInserts = buildBackstoryInserts({
    plotParagraphs: cleanPlotParagraphs(ep.longPlot),
    currentCode: ep.code,
    order: seriesOrderD,
    elements: [...(fm.characters || []), ...(fm.planet || []), ...(fm.races || [])].map((name) => {
      const lib = libByName.get(name);
      return { name, firstEpisode: lib?.firstEpisode ?? null, description: lib?.description ?? null };
    }),
    manual: sheetMoments.filter((m) => m.kind === 'backstory').map((m) => ({ para: m.para, title: m.title || null, text: m.note })),
  });
  const backstoryLines = (paraIdx) => backstoryInserts.filter((b) => b.para === paraIdx).map((b) => `> **Backstory${b.name ? `: ${b.name}` : ''}:** ${b.text}` + '\n');
  const momentLines = (paraIdx) => {
    const lines = [];
    for (const m of sheetMoments.filter((x) => x.para === paraIdx)) {
      const when = typeof m.time === 'number' ? ` [~${fmtClock(m.time)}, ${m.timeBasis === 'subtitle' ? 'subtitle time' : 'estimate'}]` : '';
      if (m.kind === 'line' || m.kind === 'both') {
        lines.push(`> **Major line**${when} **${speakerWithActor(m.speaker, actorData.byFull)}:** "${m.quote}"`, '');
        if (m.note) lines.push(`> ${m.note}`, '');
      }
      if (m.kind === 'character' || m.kind === 'both') {
        lines.push(`> **Character moment**${when} **${speakerWithActor(m.speaker, actorData.byFull)}:** ${m.kind === 'both' ? m.characterNote : m.note}`, '');
      }
    }
    return lines;
  };
  const H = '#'.repeat(level);
  const S = '#'.repeat(level + 1);
  const out = [];

  if (standalone) {
    out.push(
      'The Stargate SG-1 Companion: free study sheet.',
      `Source data exported ${exportDate}. Take this file and study it in any notes or Markdown app.`,
      ''
    );
  }
  out.push(`${H} ${ep.code}: ${ep.title}`, '');

  const facts = ep.code === 'MOVIE' ? ['The Movie: before the series'] : [`Season ${ep.season}, Episode ${ep.number}`];
  if (ep.airDate) facts.push(`First aired ${formatDate(ep.airDate)}`);
  if (ep.productionCode) facts.push(`Production code ${ep.productionCode}`);
  if (ep.writer) facts.push(`Written by ${ep.writer}`);
  if (ep.director) facts.push(`Directed by ${ep.director}`);
  if (ep.runtime) facts.push(`Runtime ${ep.runtime} minutes`);
  if (ep.tvmazeRating) facts.push(`TVMaze rating ${ep.tvmazeRating}`);
  out.push(...facts.map((f) => `- ${f}`), '');

  const summary = ep.summary || ep.wikiSynopsis || '';
  if (summary) out.push(`${S} Summary`, '', summary.trim(), '');

  // Before You Watch briefing, at the top of the sheet, before the plot.
  {
    const bInput = assemblePromptInput({
      fm, ep, questions: questions[ep.code] || [], libByName, libBySlug, countsBySlug, context: 'sheet',
    });
    const bRaw = buildBriefing({
      ...bInput,
      rating: ep.tvmazeRating || 0,
      season: ep.season || 0,
      number: ep.number || 0,
      seasonTotal: seasonTotalsD.get(ep.season) || 1,
      guestNames: (ep.guestCast || []).map((g) => g.character),
    }, briefingCtx);
    const bSeen = new Set();
    const briefingForms = actorData.forms.filter(
      (f) => ![...(fm.races || []), ...(fm.technology || [])].includes(f.full)
    );
    const bAnn = (t) => annotateActors(t, briefingForms, bSeen);
    out.push(`${S} Before you watch`, '');
    out.push('Everything here is safe to read first: the catch-up uses only earlier episodes, and nothing in this briefing gives away what happens in this one.', '');
    out.push(`**The cold open.** ${bAnn(bRaw.coldOpen.happening)}`, '');
    for (const p of bRaw.coldOpen.people) {
      out.push(`- **${speakerWithActor(p.name, actorData.byFull)}**${p.note ? `: ${p.note}` : ''}`);
    }
    if (bRaw.coldOpen.people.length) out.push('');
    out.push('**What to watch for**', '');
    for (const w of bRaw.coldOpen.watchFor) out.push(`- ${bAnn(w)}`);
    out.push('');
    out.push('**What you need to know**', '');
    if (bRaw.catchUp.opener) out.push(bAnn(bRaw.catchUp.opener), '');
    for (const it of bRaw.catchUp.items) {
      out.push(`- **${it.label}:** ${bAnn(it.text)}${it.link ? ' (The film has its own page on the site.)' : ''}`);
    }
    if (bRaw.catchUp.items.length) out.push('');
    const incoming = incomingByCode.get(ep.code) || [];
    if (incoming.length) {
      out.push('**You have seen this before**', '');
      for (const { fromCode, cb } of incoming) {
        const fromTitle = fromCode === 'MOVIE' ? 'Stargate, the 1994 film' : (episodes.find((e) => e.code === fromCode)?.title || fromCode);
        const label = fromCode === 'MOVIE' ? 'The film' : `${fromCode}: ${fromTitle}`;
        out.push(`- **${label}:** ${cb.seenNote || String(cb.note || '').replace(/^This comes back:\s*/i, '')}`);
      }
      out.push('');
    }
    if (bRaw.oneToWatch.watch.length || bRaw.oneToWatch.stakes || bRaw.oneToWatch.arcsLine) {
      out.push('**One to watch**', '');
      for (const w of bRaw.oneToWatch.watch) out.push(`- ${bAnn(w.line)}`);
      if (bRaw.oneToWatch.stakes) out.push(bAnn(bRaw.oneToWatch.stakes));
      if (bRaw.oneToWatch.arcsLine) out.push(bRaw.oneToWatch.arcsLine);
      out.push('');
    }
    if (bRaw.motivations.length) {
      out.push('**Going in: what they want**', '');
      for (const m of bRaw.motivations) out.push(`- **${speakerWithActor(m.who, actorData.byFull)}:** ${bAnn(m.text)}`);
      out.push('', 'Drawn from the episode\'s premise and opening, not from how it ends.', '');
    }
    out.push('**The music**', '');
    if (bRaw.music.credit) out.push(`**${bRaw.music.credit}**`, '');
    for (const n of bRaw.music.notes) out.push(n, '');
    if (bRaw.music.defaultLine) out.push(bRaw.music.defaultLine, '');
    out.push(`${bRaw.music.source ? `Source: ${bRaw.music.source}. ` : ''}The full story is on the Music page of the site.`, '');
  }

  if (ep.longPlot && ep.longPlot.trim()) {
    const plotParas = cleanPlotParagraphs(ep.longPlot);
    const t = computeTimings(plotParas, ep.runtime || 0, timingOverrides.get(ep.code) || null);
    // Major events in gold and derived Major lines, the same rule based
    // derivations as the site (src/lib/events.mjs, src/lib/majorlines.mjs).
    const sheetEntries = [];
    const sheetLinked = new Set();
    const pushSheetEntry = (rawName) => {
      const lib = libByName.get(rawName);
      const name = lib?.name || rawName;
      sheetLinked.add(name);
      if (lib) {
        sheetEntries.push({
          name, category: lib.category,
          firstEpisode: lib.firstEpisode ?? null, lastEpisode: lib.lastEpisode ?? null,
          count: countsBySlug.get(lib.slug) || 0,
        });
      }
    };
    (fm.characters || []).forEach(pushSheetEntry);
    (fm.planet || []).forEach(pushSheetEntry);
    (fm.races || []).forEach(pushSheetEntry);
    (fm.technology || []).forEach(pushSheetEntry);
    for (const g of ep.guestCast || []) sheetLinked.add(g.character);
    const sheetArcs = (fm.arc || []).map((a) => {
      const lib = libByName.get(a);
      return { name: lib?.name || a, firstEpisode: lib?.firstEpisode ?? null, lastEpisode: lib?.lastEpisode ?? null };
    });
    const sheetEvents = deriveMajorEvents({
      code: ep.code, season: ep.season || 0, number: ep.number || 0,
      seasonTotal: seasonTotalsD.get(ep.season) || 1,
      plotParagraphs: plotParas, entries: sheetEntries, arcs: sheetArcs,
      deaths: deathsAll, linkedNames: [...sheetLinked],
    });
    const flatSheetQuotes = [];
    for (const group of Array.isArray(ep.quotes) ? ep.quotes : []) {
      for (const q of Array.isArray(group) ? group : [group]) {
        if (q && q.line) flatSheetQuotes.push({ speaker: q.speaker || '', line: String(q.line) });
      }
    }
    const sheetLines = deriveMajorLines({
      quotes: flatSheetQuotes,
      plotParagraphs: plotParas,
      linkedNames: [...(fm.characters || []), ...(ep.guestCast || []).map((g) => g.character)],
      counts: countsByName,
      momentTexts: sheetMoments.flatMap((m) => [m.quote, m.note, m.characterNote].filter(Boolean)),
    });
    const flowLines = (paraIdx) => {
      const lines = [];
      const est = t.paraBasis ? t.paraBasis[paraIdx] === 'estimate' : t.estimated;
      const when = ` [~${fmtClock(t.paraStart[paraIdx] || 0)}, ${est ? 'estimate' : 'subtitle time'}]`;
      for (const e of sheetEvents.filter((x) => x.para === paraIdx)) {
        lines.push(`> **Major event**${when} ${e.note}`, '');
      }
      for (const l of sheetLines.placed.filter((x) => x.para === paraIdx)) {
        lines.push(`> **Major line**${when} **${speakerWithActor(l.speaker, actorData.byFull)}:** "${l.quote}"`, '');
      }
      return lines;
    };
    out.push(`${S} Plot`, '');
    out.push(t.estimated ? 'Times are estimates, worked out from where each part sits in the episode. Check them against your own copy; they are not frame exact.' : 'Times for each part are anchored to the episode subtitle file, matched to the dialogue.', '');
    const tr = transcripts[ep.code];
    if (tr) out.push(`Transcript: [Read the transcript](${tr.url}) at the Stargate Wiki${tr.fallback ? ' (link goes to the episode page, which links to its transcript)' : ''}.`, '');

    // Explained plot (Phil's template) as the main plot section.
    const sheetInput = assemblePromptInput({
      fm, ep, questions: questions[ep.code] || [], libByName, libBySlug, countsBySlug, context: 'sheet',
    });
    sheetInput.plotParagraphs = plotParas;
    const explained = buildExplainedPlot(sheetInput, (name) => libByName.get(name) || null);
    if (explained) {
      explained.parts.forEach((part, i) => {
        const c = t.chunks[i];
        out.push(`**Part ${i + 1} of ${explained.parts.length}: ${part.title} · ${t.estimated ? 'Estimate ' : ''}~${fmtClock(c.start)} to ~${fmtClock(c.end)}**`, '');
        const flatB = part.groups.flatMap((g) => g.bullets);
        const annB = annotateActorsGroup(flatB.map((b) => b.text), actorData.forms);
        let bi2 = 0;
        for (const g of part.groups) {
          if (g.heading) out.push(`**${g.heading}**`, '');
          for (const b of g.bullets) out.push(`- ${b.lead ? `**${b.lead}:** ` : ''}${annB[bi2++]}`, '');
        }
        const partParas = new Set(part.groups.flatMap((g) => g.bullets.map((b) => b.paraIndex)));
        for (const pi of [...partParas].sort((a, b) => a - b)) {
          out.push(...momentLines(pi));
          out.push(...flowLines(pi));
        }
      });
    }

    out.push(`${S} Original plot text`, '');
    {
      const annParas = [];
      for (let ci = 0; ci < plotParas.length; ci += 4) {
        annParas.push(...annotateActorsGroup(plotParas.slice(ci, ci + 4), actorData.forms));
      }
      plotParas.forEach((p, i) => {
        if (i % 4 === 0) {
          const c = t.chunks[i / 4];
          out.push(`**Plot part ${i / 4 + 1} of ${t.chunks.length} · ${t.estimated ? 'Estimate ' : ''}~${fmtClock(c.start)} to ~${fmtClock(c.end)}**`, '');
        }
        for (const bl of backstoryLines(i)) out.push(bl, '');
        out.push(annParas[i], '');
        out.push(...momentLines(i));
        out.push(...flowLines(i));
        {
          const rd = referencesByCode.get(ep.code);
          if (rd) {
            const est = t.paraBasis ? t.paraBasis[i] === 'estimate' : t.estimated;
            const when = ` [~${fmtClock(t.paraStart[i] || 0)}, ${est ? 'estimate' : 'subtitle time'}]`;
            for (const r of (rd.references || []).filter((x) => x.para === i)) {
              out.push(`> **Reference**${when} ${r.moment} Points at **${r.work}**${r.creator ? ` by ${r.creator}` : ''}${r.year ? ` (${r.year})` : ''}. ${r.explainer || ''}`, '');
            }
            for (const r of (rd.memes || []).filter((x) => x.para === i)) {
              out.push(`> **Meme**${when} **${r.name}**: ${r.moment} ${r.usage || ''}`, '');
            }
            for (const r of (rd.callbacks || []).filter((x) => x.para === i)) {
              out.push(`> **This comes back**${when} ${r.note} (${r.laterCode}: ${r.laterTitle || r.laterCode})`, '');
            }
          }
        }
        {
          const cm = crisisMoment;
          const dc = !cm ? pickCrisis({ plotParagraphs: plotParas }) : null;
          const cr = cm
            ? { para: cm.para, time: cm.time, basis: cm.timeBasis, text: cm.note }
            : dc
              ? { para: dc.para, time: null, basis: 'guide', text: dc.statement }
              : null;
          if (cr && cr.para === i) {
            const when = typeof cr.time === 'number' ? ` [~${fmtClock(cr.time)}, ${cr.basis === 'subtitle' ? 'subtitle time' : 'estimate'}]` : '';
            out.push(`> **The Crisis**${when} ${cr.text}`, '');
          }
        }
      });
    }
  }

  out.push(...listSection(`${S} Characters`, fm.characters));
  out.push(...listSection(`${S} Planets`, fm.planet));
  out.push(...listSection(`${S} Races`, fm.races));
  out.push(...listSection(`${S} Technology`, fm.technology));
  out.push(...listSection(`${S} Story arcs`, fm.arc));

  if (Array.isArray(ep.guestCast) && ep.guestCast.length > 0) {
    out.push(`${S} Guest cast`, '', ...ep.guestCast.map((g) => `- ${g.character} (${g.actor})`), '');
  }

  const quoteGroups = Array.isArray(ep.quotes) ? ep.quotes : [];
  const quoteLines = [];
  for (const group of quoteGroups) {
    for (const q of Array.isArray(group) ? group : [group]) {
      if (!q || !q.line) continue;
      const text = String(q.line).replace(/\n/g, '\n> ');
      quoteLines.push(q.speaker ? `> **${q.speaker}:** ${text}` : `> ${text}`, '');
    }
  }
  if (quoteLines.length > 0) out.push(`${S} Quotes`, '', ...quoteLines);

  // Sidelines in this episode.
  {
    const tags = tagEpisode({
      plotParagraphs: cleanPlotParagraphs(ep.longPlot),
      summary: fm.summary || '',
      races: fm.races || [],
      manualTags: sheetMoments.filter((m) => m.sideline).map((m) => ({ id: m.sideline, note: m.note, para: m.para })),
    }, sidelinesData.sidelines);
    if (tags.length) {
      out.push(`${S} Sidelines in this episode`, '');
      const byId = new Map(sidelinesData.sidelines.map((d) => [d.id, d]));
      for (const t of tags) out.push(`- **${byId.get(t.id)?.title}:** ${t.note}`, '');
    }
  }

  const goa = goauldByCode.get(ep.code);
  if (goa) {
    out.push(`${S} Goa'uld in this ${ep.code === 'MOVIE' ? 'film' : 'episode'}`, '');
    if (Array.isArray(goa.lines) && goa.lines.length > 0) {
      for (const l of goa.lines) {
        const where = l.scene ? l.scene : l.chunk ? `Plot part ${l.chunk}` : '';
        out.push(`- **${l.speaker}**: "${l.text}"${where ? ` (${where})` : ''}${typeof l.time === 'number' ? ` [~${fmtClock(l.time)}, ${l.timeBasis === 'subtitle' ? 'subtitle time' : 'estimate'}]` : ''}`);
        out.push(`  Translation: ${l.translation ? `"${l.translation}"` : 'No published translation'}${l.translatedInEpisode ? ' (translated in the episode itself)' : ''}`);
        if (l.note) out.push(`  Note: ${l.note}`);
        out.push(`  Source: ${l.source}`, '');
      }
    } else {
      out.push(goa.note || "No Goa'uld is spoken in this episode.", '');
    }
  }

  const rd = referencesByCode.get(ep.code);
  if (rd) {
    const t2 = ep.longPlot ? computeTimings(cleanPlotParagraphs(ep.longPlot), ep.runtime || 0, timingOverrides.get(ep.code) || null) : null;
    const whenFor = (r) => {
      if (typeof r.para === 'number' && t2) {
        const est = t2.paraBasis ? t2.paraBasis[r.para] === 'estimate' : t2.estimated;
        return ` [~${fmtClock(t2.paraStart[r.para] || 0)}, ${est ? 'estimate' : 'subtitle time'}]`;
      }
      return r.scene ? ` (${r.scene})` : '';
    };
    out.push(`${S} References and allusions`, '');
    const refs = rd.references || [], memes = rd.memes || [], cbs = rd.callbacks || [];
    if (refs.length || memes.length || cbs.length) {
      for (const r of refs) {
        out.push(`- **Reference**${whenFor(r)} ${r.moment} Points at **${r.work}**${r.creator ? ` by ${r.creator}` : ''}${r.year ? ` (${r.year})` : ''} (${r.kind}).`);
        if (r.explainer) out.push(`  ${r.explainer}`);
        if (r.source) out.push(`  Source: ${r.source}`);
        out.push('');
      }
      for (const r of memes) {
        out.push(`- **Meme**${whenFor(r)} **${r.name}**: ${r.moment}`);
        if (r.usage) out.push(`  ${r.usage}`);
        if (r.seeAlso) out.push(`  The full story of this one is told under ${r.seeAlso} in this Companion.`);
        if (r.source) out.push(`  Source: ${r.source}`);
        out.push('');
      }
      for (const r of cbs) {
        out.push(`- **This comes back**${whenFor(r)} ${r.note} (${r.laterCode}: ${r.laterTitle || r.laterCode})`);
        if (r.source) out.push(`  Source: ${r.source}`);
        out.push('');
      }
    } else {
      out.push(`No references, memes or callbacks are documented for this ${ep.code === 'MOVIE' ? 'film' : 'episode'} in the sources checked: ${(rd.sourcesChecked || []).join('; ')}.`, '');
    }
    out.push(`${S} Production and details`, '');
    const prod = rd.production || {};
    const prodCats = [
      ['locations', 'Filming locations'], ['broadcast', 'Broadcast'], ['commentary', 'Commentary'],
      ['homeMedia', 'Home media'], ['goofs', 'Goofs and errors'], ['explainers', 'The real world behind it'],
    ];
    let anyProd = false;
    for (const [key, label] of prodCats) {
      const items = Array.isArray(prod[key]) ? prod[key] : [];
      if (!items.length) continue;
      anyProd = true;
      out.push(`**${label}**`, '');
      for (const it of items) {
        out.push(key === 'explainers' ? `- **${it.term}:** ${it.text}` : `- ${it.text}`);
        if (it.source) out.push(`  Source: ${it.source}`);
      }
      out.push('');
    }
    if (!anyProd) {
      out.push(`No production details are documented for this ${ep.code === 'MOVIE' ? 'film' : 'episode'} in the sources checked: ${(rd.sourcesChecked || []).join('; ')}.`, '');
    }
  }

  if (ep.trivia && ep.trivia.trim()) {
    const items = ep.trivia.split('\n').map((t) => t.trim()).filter(Boolean);
    if (items.length > 0) out.push(`${S} Trivia`, '', ...items.map((t) => `- ${t}`), '');
  }

  const qs = questions[ep.code] || [];
  if (qs.length > 0) {
    out.push(`${S} Study questions`, '', ...qs.map((q, i) => `${i + 1}. ${q}`), '');
  }

  // AI recreation prompts: identical to the episode page on the site.
  const SS = '#'.repeat(level + 2);
  const ai = buildAiPrompts(assemblePromptInput({
    fm, ep, questions: qs, libByName, libBySlug, countsBySlug, context: 'sheet',
  }));
  out.push(`${S} AI recreation prompts`, '');
  out.push('Copy a prompt into Nano Banana Pro in Gemini for an image. Use the NotebookLM prompts with this sheet as the source for a slide deck, an audio overview or a video overview. Use the shorts prompts in Gemini or Claude with this sheet to script vertical videos. Characters are described in-universe only, never by actor. Maps are artistic recreations, not canon cartography.', '');
  out.push(`${SS} Scene image (Nano Banana Pro)`, '', ai.scene.prompt, '');
  for (const c of ai.characters) {
    out.push(`${SS} ${c.label} (Nano Banana Pro)`, '', c.prompt, '');
  }
  out.push(`${SS} ${ai.map.title} (Nano Banana Pro)`, '', ai.map.prompt, '');
  out.push(`${SS} NotebookLM slide deck`, '', 'Steps:', '', ...ai.notebook.steps.map((s, i) => `${i + 1}. ${s}`), '', 'Prompt:', '', ai.notebook.prompt, '');
  out.push(`${SS} NotebookLM audio overview`, '', 'Steps:', '', ...ai.audio.steps.map((s, i) => `${i + 1}. ${s}`), '', 'Prompt:', '', ai.audio.prompt, '');
  out.push(`${SS} NotebookLM video overview`, '', 'Steps:', '', ...ai.video.steps.map((s, i) => `${i + 1}. ${s}`), '', 'Prompt:', '', ai.video.prompt, '');
  const SSS = '#'.repeat(level + 3);
  const hookLine = ai.shorts.hook.speaker
    ? `"${ai.shorts.hook.text}" (${ai.shorts.hook.speaker})`
    : `"${ai.shorts.hook.text}"`;
  out.push(`${SS} Shorts pack`, '');
  out.push(`Hook line for the recap short: ${hookLine} (${ai.shorts.hook.source === 'quote' ? 'a real line from this episode' : 'from the episode summary; this episode has no quotes in the Companion data'}).`, '');
  out.push(`${SSS} ${ai.shorts.recap.label}`, '', ai.shorts.recap.prompt, '');
  out.push(`${SSS} ${ai.shorts.moment.label}`, '', ai.shorts.moment.prompt, '');

  out.push(`${S} My notes`, '', 'Write your own summary, key moments and questions here.', '');
  return out.join('\n');
}

// Episode files
const epDir = path.join(root, 'public', 'downloads', 'episodes');
const seasonDir = path.join(root, 'public', 'downloads', 'seasons');
for (const dir of [epDir, seasonDir]) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

for (const ep of episodes) {
  writeFileSync(path.join(epDir, `${ep.code}.md`), episodeSheet(ep, 1, true));
}

// The 1994 film: a study sheet like an episode sheet, kept out of the 213.
const movieData = movieDataEarly;
frontmatterByCode.set('MOVIE', {
  code: 'MOVIE',
  characters: movieData.characters,
  planet: movieData.planets,
  races: movieData.races,
  technology: movieData.technology,
  arc: movieData.arcs,
});
const movieEp = {
  code: 'MOVIE', season: 0, number: 0, title: movieData.title,
  airDate: movieData.airDate, runtime: movieData.runtime,
  writer: movieData.writer, director: movieData.director,
  productionCode: '', tvmazeRating: 0,
  summary: movieData.summary, longPlot: movieData.longPlot,
  quotes: movieData.quotes, trivia: movieData.trivia.join('\n'),
  guestCast: movieData.cast.map((c) => ({ character: c.character, actor: c.actor })),
  wikiUrl: movieData.wikiUrl,
};
writeFileSync(path.join(epDir, 'MOVIE.md'), episodeSheet(movieEp, 1, true));

// Season packs
const seasons = [...new Set(episodes.map((e) => e.season))].sort((a, b) => a - b);
for (const s of seasons) {
  const inSeason = episodes.filter((e) => e.season === s);
  const out = [
    `# Stargate SG-1: Season ${s}`,
    '',
    'The Stargate SG-1 Companion: season study pack.',
    `Source data exported ${exportDate}. Take this file and study it in any notes or Markdown app.`,
    '',
    `Episodes in this pack: ${inSeason.length}, in order.`,
    '',
  ];
  if (s === 1) {
    out.push(
      'Before the series: the 1994 film Stargate comes before Season 1. Its full study sheet is included at the front of this pack and is also a separate download (episodes/MOVIE.md).',
      '',
      '---',
      '',
      episodeSheet(movieEp, 2, false),
    );
  }
  for (const ep of inSeason) {
    out.push('---', '', episodeSheet(ep, 2, false));
  }
  const name = `season-${String(s).padStart(2, '0')}.md`;
  writeFileSync(path.join(seasonDir, name), out.join('\n'));
}

console.log(`Downloads generated: ${episodes.length} episode sheets plus the film sheet (MOVIE.md), ${seasons.length} season packs (export ${exportDate}).`);
