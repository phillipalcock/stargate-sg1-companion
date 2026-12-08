// Build-time validation for The Stargate SG-1 Companion.
// FAILS the build on: missing episode sections, duplicate library entries,
// missing questions data, or the fixed arc-name regression.
// WARNS loudly on: truncated plots in the source data, and library entries
// with zero episode links (suppressed from public pages until linked).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAiPrompts, assemblePromptInput, cleanPlotParagraphs } from '../src/lib/prompts.mjs';
import { buildExplainedPlot } from '../src/lib/explained.mjs';
import { buildActorForms, annotateActors, annotateActorsGroup } from '../src/lib/actors.mjs';
import { tagEpisode } from '../src/lib/sidelines.mjs';
import sidelinesData from '../src/data/sidelines.json' with { type: 'json' };
import { pickCrisis } from '../src/lib/crisis.mjs';
import { buildBackstoryInserts } from '../src/lib/backstory.mjs';
import { buildBriefingContext, buildBriefing, setMovieSummary, musicEpisodeNotes } from '../src/lib/briefing.mjs';
import { deriveMajorEvents, parseDeaths } from '../src/lib/events.mjs';
import { deriveMajorLines } from '../src/lib/majorlines.mjs';
import { collectCharacterMoments } from '../src/lib/charactermoments.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fails = [];
const warns = [];

const exp = JSON.parse(readFileSync(path.join(root, 'data', 'stargate-sg1-companion-export.json'), 'utf8'));
const questions = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'questions.json'), 'utf8'));

// Episodes: count, summary, plot
if (exp.episodes.length !== 213) fails.push(`Expected 213 episodes in export, found ${exp.episodes.length}`);
const TERMINAL = /[.!?"”’…)]\s*$/;
const truncated = [];
for (const e of exp.episodes) {
  if (!e.summary || !e.summary.trim()) fails.push(`${e.code}: missing summary`);
  if (!e.longPlot || !e.longPlot.trim()) fails.push(`${e.code}: missing plot`);
  else if (!TERMINAL.test(e.longPlot.trim())) truncated.push(e.code);
  const qs = questions[e.code];
  if (!qs || qs.length !== 3) warns.push(`${e.code}: has ${qs ? qs.length : 0} study questions (expected 3)`);
}
if (truncated.length) {
  warns.push(`TRUNCATED PLOTS in source data (shown to last complete sentence on the site): ${truncated.join(', ')}`);
}

// Questions regression guard: the library arc is "The Goa'uld War".
const qText = JSON.stringify(questions);
if (qText.includes("Tau'ri-Goa'uld War")) fails.push('Study questions still use "Tau\'ri-Goa\'uld War"; library name is "The Goa\'uld War"');

// Library: duplicates and zero-count entries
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
    try { data[key] = JSON.parse(raw); } catch { data[key] = raw; }
  }
  return data;
}
const libDir = path.join(root, 'src', 'content', 'library');
const seenNames = new Map();
const seenSlugs = new Map();
const zero = [];
for (const name of readdirSync(libDir)) {
  if (!name.endsWith('.md')) continue;
  const fm = parseFrontmatter(path.join(libDir, name));
  const key = String(fm.name || '').toLowerCase();
  if (seenNames.has(key)) fails.push(`Duplicate library name "${fm.name}" (${seenNames.get(key)}, ${name})`);
  seenNames.set(key, name);
  if (seenSlugs.has(fm.slug)) fails.push(`Duplicate library slug "${fm.slug}"`);
  seenSlugs.set(fm.slug, name);
  if (!fm.episodeCount) zero.push(fm.name);
}
if (zero.length) {
  warns.push(`ZERO-LINK library entries (hidden from index and search): ${zero.join(', ')}`);
}

// Episode content files: required fields
const epDir = path.join(root, 'src', 'content', 'episodes');
let epFiles = 0;
const epFmByCode = new Map();
for (const name of readdirSync(epDir)) {
  if (!name.endsWith('.md') || name.startsWith('_')) continue;
  epFiles++;
  const fm = parseFrontmatter(path.join(epDir, name));
  if (fm.code) epFmByCode.set(fm.code, fm);
  for (const field of ['title', 'code', 'season', 'episode']) {
    if (fm[field] === undefined || fm[field] === '') fails.push(`${name}: missing frontmatter field ${field}`);
  }
}
if (epFiles !== 213) fails.push(`Expected 213 episode content files, found ${epFiles}`);

// AI recreation prompts: every episode must yield a scene, a map and a
// NotebookLM prompt, plus at least one character or alien prompt.
{
  const libByName = new Map((exp.library || []).map((l) => [l.name, l]));
  const libBySlug = new Map((exp.library || []).map((l) => [l.slug, l]));
  const countsBySlug = new Map();
  for (const name of readdirSync(libDir)) {
    if (!name.endsWith('.md')) continue;
    const fm = parseFrontmatter(path.join(libDir, name));
    if (fm.slug) countsBySlug.set(fm.slug, fm.episodeCount || 0);
  }
  let sceneCount = 0, charCount = 0, mapCount = 0, nbCount = 0;
  let audioCount = 0, videoCount = 0, shortsCount = 0, hookQuoteCount = 0;
  const noScene = [], noChar = [], noAudio = [], noVideo = [], noShorts = [];
  for (const e of exp.episodes) {
    const fm = epFmByCode.get(e.code) || {};
    const ai = buildAiPrompts(assemblePromptInput({
      fm, ep: e, questions: questions[e.code] || [], libByName, libBySlug, countsBySlug, context: 'site',
    }));
    if (ai.scene.prompt && ai.scene.prompt.length > 100) sceneCount++;
    else noScene.push(e.code);
    charCount += ai.characters.length;
    if (ai.characters.length === 0) noChar.push(e.code);
    if (ai.map.prompt) mapCount++;
    if (ai.notebook.prompt.includes(e.code)) nbCount++;
    if (ai.audio && ai.audio.prompt.includes(e.code) && ai.audio.steps.length >= 3) audioCount++;
    else noAudio.push(e.code);
    if (ai.video && ai.video.prompt.includes(e.code) && ai.video.steps.length >= 3) videoCount++;
    else noVideo.push(e.code);
    if (ai.shorts && ai.shorts.recap.prompt && ai.shorts.moment.prompt && ai.shorts.hook && ai.shorts.hook.text) {
      shortsCount++;
      if (ai.shorts.hook.source === 'quote') hookQuoteCount++;
    } else noShorts.push(e.code);
  }
  console.log(`AI prompts: ${sceneCount} scene, ${charCount} character/alien, ${mapCount} map, ${nbCount} NotebookLM deck, ${audioCount} audio overview, ${videoCount} video overview, ${shortsCount} shorts packs (hook from a real quote on ${hookQuoteCount}) across ${exp.episodes.length} episodes.`);
  if (noScene.length) warns.push(`AI PROMPTS: episodes with no usable scene prompt: ${noScene.join(', ')}`);
  if (noChar.length) warns.push(`AI PROMPTS: episodes with no character or alien prompt: ${noChar.join(', ')}`);
  if (mapCount !== exp.episodes.length) warns.push(`AI PROMPTS: only ${mapCount} of ${exp.episodes.length} episodes produced a map prompt`);
  if (nbCount !== exp.episodes.length) warns.push(`AI PROMPTS: only ${nbCount} of ${exp.episodes.length} episodes produced a NotebookLM prompt naming the episode`);
  if (noAudio.length) warns.push(`AI PROMPTS: episodes with no audio overview prompt: ${noAudio.join(', ')}`);
  if (noVideo.length) warns.push(`AI PROMPTS: episodes with no video overview prompt: ${noVideo.join(', ')}`);
  if (noShorts.length) warns.push(`AI PROMPTS: episodes with no complete shorts pack: ${noShorts.join(', ')}`);
}

console.log('=== Companion validation ===');
console.log(`Episodes: ${exp.episodes.length} in export, ${epFiles} content files.`);
// Transcripts and plot timings coverage.
try {
  const tr = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'transcripts.json'), 'utf8'));
  let direct = 0;
  let fb = 0;
  const missingTr = [];
  for (const ep of exp.episodes) {
    const t = tr[ep.code];
    if (!t) missingTr.push(ep.code);
    else if (t.fallback) fb++;
    else direct++;
  }
  // Explained plot coverage: every episode must produce titled parts.
try {
  const fmByCode = new Map();
  const epDir = path.join(root, 'src', 'content', 'episodes');
  for (const name of readdirSync(epDir)) {
    if (!name.endsWith('.md') || name.startsWith('_')) continue;
    const text = readFileSync(path.join(epDir, name), 'utf8');
    const end = text.indexOf('\n---', 3);
    const data = {};
    for (const line of text.slice(3, end).trim().split('\n')) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const raw = line.slice(idx + 1).trim();
      try { data[key] = JSON.parse(raw); } catch { data[key] = raw; }
    }
    if (data.code) fmByCode.set(data.code, data);
  }
  const libByNameV = new Map((exp.library || []).map((l) => [l.name, l]));
  const libBySlugV = new Map((exp.library || []).map((l) => [l.slug, l]));
  let exParts = 0, exBullets = 0, exLeads = 0, exDefs = 0, exIntros = 0;
  const titleSources = { rule: 0, entity: 0, headline: 0, override: 0 };
  const noExplained = [];
  for (const ep of exp.episodes) {
    const fm = fmByCode.get(ep.code) || {};
    const input = assemblePromptInput({ fm, ep, questions: questions[ep.code] || [], libByName: libByNameV, libBySlug: libBySlugV, countsBySlug: new Map(), context: 'sheet' });
    const ex = buildExplainedPlot(input, (name) => libByNameV.get(name) || null);
    if (!ex || !ex.parts.length || ex.parts.some((pt) => !pt.title)) { noExplained.push(ep.code); continue; }
    exParts += ex.stats.parts; exBullets += ex.stats.bullets; exLeads += ex.stats.bulletsWithLead;
    exDefs += ex.stats.definitions; exIntros += ex.stats.intros;
    for (const k of Object.keys(titleSources)) titleSources[k] += ex.stats.titles[k] || 0;
  }
  console.log(`Explained plot: ${exParts} titled parts, ${exBullets} bullets (${exLeads} with bold leads, ${Math.round((exLeads / Math.max(1, exBullets)) * 100)}%), ${exDefs} first-use definitions, ${exIntros} character introductions across ${exp.episodes.length} episodes. Part titles: ${titleSources.rule} by rule, ${titleSources.entity} by place, ${titleSources.headline} by headline, ${titleSources.override} hand-written override.`);
  if (noExplained.length) warns.push(`EXPLAINED PLOT: episodes with no explained version or an untitled part: ${noExplained.join(', ')}`);
} catch (e) {
  warns.push(`explained plot validation failed: ${e.message}`);
}

// ---- Moments (major lines and character moments) + actor names ----
try {
  const mdir = path.join(root, 'src', 'data', 'moments');
  let mFiles = 0, mTotal = 0, mPhil = 0;
  if (existsSync(mdir)) {
    for (const name of readdirSync(mdir)) {
      if (!name.endsWith('.json')) continue;
      const m = JSON.parse(readFileSync(path.join(mdir, name), 'utf8'));
      mFiles++;
      mTotal += (m.moments || []).length;
      mPhil += (m.moments || []).filter((x) => x.philFlag).length;
    }
  }
  console.log(`Moments: ${mTotal} flagged moments in ${mFiles} episode files (${mPhil} flagged by Phil).`);

  // Actor names: annotate S01E01 explained parts 1 and 6 and spot check.
  const libChars = (exp.library || []).filter((l) => l.category === 'character');
  const fmByCodeA = new Map();
  {
    const epDir = path.join(root, 'src', 'content', 'episodes');
    for (const name of readdirSync(epDir)) {
      if (!name.endsWith('.md')) continue;
      const text = readFileSync(path.join(epDir, name), 'utf8');
      const end = text.indexOf('\n---', 3);
      const data = {};
      for (const line of text.slice(3, end).trim().split('\n')) {
        const idx = line.indexOf(':');
        if (idx === -1) continue;
        const key = line.slice(0, idx).trim();
        const raw = line.slice(idx + 1).trim();
        try { data[key] = JSON.parse(raw); } catch { data[key] = raw; }
      }
      if (data.code) fmByCodeA.set(data.code, data);
    }
  }
  const libByNameA = new Map((exp.library || []).map((l) => [l.name, l]));
  const libBySlugA = new Map((exp.library || []).map((l) => [l.slug, l]));
  const annotatePart = (ep, partIdx) => {
    const fm = fmByCodeA.get(ep.code) || {};
    const input = assemblePromptInput({ fm, ep, questions: questions[ep.code] || [], libByName: libByNameA, libBySlug: libBySlugA, countsBySlug: new Map(), context: 'sheet' });
    const ex = buildExplainedPlot(input, (name) => libByNameA.get(name) || null);
    if (!ex || !ex.parts[partIdx]) return '';
    const ad = buildActorForms({ guestCast: ep.guestCast || [], libraryCharacters: libChars, priorityNames: fm.characters || [] });
    const texts = ex.parts[partIdx].groups.flatMap((g) => g.bullets).map((b) => b.text);
    return annotateActorsGroup(texts, ad.forms).join('\n').replace(/\*\*/g, '');
  };
  const s1 = exp.episodes.find((e) => e.code === 'S01E01');
  const part6 = annotatePart(s1, 5);
  const need6 = ["O'Neill (Richard Dean Anderson)", 'Hammond (Don S. Davis)', 'Kawalsky (Jay Acovone)', 'Samuels (Robert Wisden)', 'Ferretti (Brent Stait)'];
  const hasName = (txt, n) => txt.includes(n) || txt.includes(n.replace(' (', "'s ("));
  const missing6 = need6.filter((n) => !hasName(part6, n));
  if (missing6.length) warns.push(`ACTOR NAMES: S01E01 Part 6 is missing: ${missing6.join('; ')}`);
  const part1 = annotatePart(s1, 0);
  const need1 = ["O'Neill (Richard Dean Anderson)", 'Daniel Jackson (Michael Shanks)'];
  const missing1 = need1.filter((n) => !hasName(part1, n));
  if (missing1.length) warns.push(`ACTOR NAMES: S01E01 Part 1 is missing: ${missing1.join('; ')}`);
  let covered = 0;
  for (const ep of exp.episodes) {
    const fm = fmByCodeA.get(ep.code) || {};
    const ad = buildActorForms({ guestCast: ep.guestCast || [], libraryCharacters: libChars, priorityNames: fm.characters || [] });
    if (ad.forms.length > 0) covered++;
  }
  console.log(`Actor names: cast data gives annotation forms for ${covered} of ${exp.episodes.length} episodes; S01E01 Parts 1 and 6 spot checks ${missing1.length + missing6.length === 0 ? 'pass' : 'FAILED'}.`);
} catch (e) {
  warns.push(`moments/actor validation failed: ${e.message}`);
}

// ---- Sidelines coverage ----
try {
  const defsS = sidelinesData.sidelines;
  const perS = new Map();
  const libByNameS = new Map((exp.library || []).map((l) => [l.name, l]));
  const libBySlugS = new Map((exp.library || []).map((l) => [l.slug, l]));
  let epsTagged = 0;
  const fmByCodeS = new Map();
  {
    const epDir = path.join(root, 'src', 'content', 'episodes');
    for (const name of readdirSync(epDir)) {
      if (!name.endsWith('.md')) continue;
      const text = readFileSync(path.join(epDir, name), 'utf8');
      const end = text.indexOf('\n---', 3);
      const data = {};
      for (const line of text.slice(3, end).trim().split('\n')) {
        const idx = line.indexOf(':');
        if (idx === -1) continue;
        const key = line.slice(0, idx).trim();
        const raw = line.slice(idx + 1).trim();
        try { data[key] = JSON.parse(raw); } catch { data[key] = raw; }
      }
      if (data.code) fmByCodeS.set(data.code, data);
    }
  }
  for (const ep of exp.episodes) {
    const fm = fmByCodeS.get(ep.code) || {};
    const input = assemblePromptInput({ fm, ep, questions: questions[ep.code] || [], libByName: libByNameS, libBySlug: libBySlugS, countsBySlug: new Map(), context: 'sheet' });
    const tags = tagEpisode({ plotParagraphs: input.plotParagraphs, summary: ep.summary || '', races: fm.races || [] }, defsS);
    if (tags.length) epsTagged++;
    for (const t of tags) perS.set(t.id, (perS.get(t.id) || 0) + 1);
  }
  const parts = defsS.map((d) => `${d.id} ${perS.get(d.id) || 0}`);
  const thin = defsS.filter((d) => (perS.get(d.id) || 0) < 5).map((d) => d.id);
  console.log(`Sidelines: ${epsTagged} of ${exp.episodes.length} episodes carry at least one rule based tag (${parts.join(', ')}). Manual moment tags add more on episode pages.${thin.length ? ` Thin coverage: ${thin.join(', ')}.` : ''}`);
} catch (e) {
  warns.push(`sidelines validation failed: ${e.message}`);
}

// ---- Crisis and backstory coverage ----
try {
  let crisisManual = 0, crisisDerived = 0;
  const crisisExceptions = [];
  let backManual = 0, backGenerated = 0, backEpisodes = 0;
  const orderC = ['MOVIE', ...exp.episodes.map((e) => e.code)];
  const libByNameC = new Map((exp.library || []).map((l) => [l.name, l]));
  const libBySlugC = new Map((exp.library || []).map((l) => [l.slug, l]));
  const fmByCodeC2 = new Map();
  {
    const epDir = path.join(root, 'src', 'content', 'episodes');
    for (const name of readdirSync(epDir)) {
      if (!name.endsWith('.md')) continue;
      const text = readFileSync(path.join(epDir, name), 'utf8');
      const end = text.indexOf('\n---', 3);
      const data = {};
      for (const line of text.slice(3, end).trim().split('\n')) {
        const idx = line.indexOf(':');
        if (idx === -1) continue;
        const key = line.slice(0, idx).trim();
        const raw = line.slice(idx + 1).trim();
        try { data[key] = JSON.parse(raw); } catch { data[key] = raw; }
      }
      if (data.code) fmByCodeC2.set(data.code, data);
    }
  }
  const mdirC = path.join(root, 'src', 'data', 'moments');
  const momentsByCodeC = new Map();
  if (existsSync(mdirC)) {
    for (const name of readdirSync(mdirC)) {
      if (!name.endsWith('.json')) continue;
      const m = JSON.parse(readFileSync(path.join(mdirC, name), 'utf8'));
      if (m.code) momentsByCodeC.set(m.code, m.moments || []);
    }
  }
  for (const ep of exp.episodes) {
    const fm = fmByCodeC2.get(ep.code) || {};
    const input = assemblePromptInput({ fm, ep, questions: questions[ep.code] || [], libByName: libByNameC, libBySlug: libBySlugC, countsBySlug: new Map(), context: 'sheet' });
    const ms = momentsByCodeC.get(ep.code) || [];
    if (ms.some((m) => m.kind === 'crisis')) crisisManual++;
    else if (pickCrisis({ plotParagraphs: input.plotParagraphs })) crisisDerived++;
    else crisisExceptions.push(ep.code);
    const inserts = buildBackstoryInserts({
      plotParagraphs: input.plotParagraphs,
      currentCode: ep.code,
      order: orderC,
      elements: [...(fm.characters || []), ...(fm.planet || []), ...(fm.races || [])].map((name) => {
        const lib = libByNameC.get(name);
        return { name, firstEpisode: lib?.firstEpisode ?? null, description: lib?.description ?? null };
      }),
      manual: ms.filter((m) => m.kind === 'backstory').map((m) => ({ para: m.para, title: m.title || null, text: m.note })),
    });
    if (inserts.length) backEpisodes++;
    backManual += inserts.filter((b) => b.manual).length;
    backGenerated += inserts.filter((b) => !b.manual).length;
  }
  console.log(`Crisis: ${crisisManual} hand flagged, ${crisisDerived} rule derived, ${crisisExceptions.length} episodes with no derivable crisis beat (${crisisExceptions.join(', ')}).`);
  console.log(`Backstory inserts: ${backManual + backGenerated} across ${backEpisodes} episodes (${backManual} hand written, ${backGenerated} generated from library first appearances).`);
} catch (e) {
  warns.push(`crisis/backstory validation failed: ${e.message}`);
}

// ---- Major events (gold) and derived Major lines: rule based counts ----
try {
  const libByNameE = new Map((exp.library || []).map((l) => [l.name, l]));
  const countsBySlugE = new Map();
  const libEntriesE = [];
  for (const name of readdirSync(libDir)) {
    if (!name.endsWith('.md')) continue;
    const file = path.join(libDir, name);
    const fm = parseFrontmatter(file);
    if (fm.slug) countsBySlugE.set(fm.slug, fm.episodeCount || 0);
    const text = readFileSync(file, 'utf8');
    const end = text.indexOf('\n---', 3);
    libEntriesE.push({ name: fm.name, category: fm.category, body: end === -1 ? '' : text.slice(end + 4) });
  }
  const countsByNameE = new Map([...libByNameE.values()].map((l) => [l.name, countsBySlugE.get(l.slug) || 0]));
  const deathsE = parseDeaths(libEntriesE, exp.episodes.map((e) => ({ code: e.code, season: e.season, title: e.title })));
  const seasonTotalsE = new Map();
  for (const e of exp.episodes) seasonTotalsE.set(e.season, (seasonTotalsE.get(e.season) || 0) + 1);
  const mdirE = path.join(root, 'src', 'data', 'moments');
  const momentsByCodeE = new Map();
  if (existsSync(mdirE)) {
    for (const name of readdirSync(mdirE)) {
      if (!name.endsWith('.json')) continue;
      const m = JSON.parse(readFileSync(path.join(mdirE, name), 'utf8'));
      if (m.code) momentsByCodeE.set(m.code, m.moments || []);
    }
  }
  const kindCounts = {};
  let evTotal = 0, evEpisodes = 0;
  const evNone = [];
  let qTotal = 0, qEligible = 0, qPlaced = 0, qUnplaced = 0;
  const detail = {};
  for (const ep of exp.episodes) {
    const fm = epFmByCode.get(ep.code) || {};
    const plotParas = cleanPlotParagraphs(ep.longPlot);
    const entries = [];
    const linked = new Set();
    const pushE = (rawName) => {
      const lib = libByNameE.get(rawName);
      const name = lib?.name || rawName;
      linked.add(name);
      if (lib) entries.push({ name, category: lib.category, firstEpisode: lib.firstEpisode ?? null, lastEpisode: lib.lastEpisode ?? null, count: countsBySlugE.get(lib.slug) || 0 });
    };
    (fm.characters || []).forEach(pushE);
    (fm.planet || []).forEach(pushE);
    (fm.races || []).forEach(pushE);
    (fm.technology || []).forEach(pushE);
    for (const g of ep.guestCast || []) linked.add(g.character);
    const arcs = (fm.arc || []).map((a) => {
      const lib = libByNameE.get(a);
      return { name: lib?.name || a, firstEpisode: lib?.firstEpisode ?? null, lastEpisode: lib?.lastEpisode ?? null };
    });
    const events = deriveMajorEvents({
      code: ep.code, season: ep.season || 0, number: ep.number || 0,
      seasonTotal: seasonTotalsE.get(ep.season) || 1,
      plotParagraphs: plotParas, entries, arcs, deaths: deathsE, linkedNames: [...linked],
    });
    evTotal += events.length;
    for (const e of events) kindCounts[e.kind] = (kindCounts[e.kind] || 0) + 1;
    if (events.length) evEpisodes++;
    else evNone.push(ep.code);
    const flatQ = [];
    for (const group of Array.isArray(ep.quotes) ? ep.quotes : []) {
      for (const q of Array.isArray(group) ? group : [group]) {
        if (q && q.line) flatQ.push({ speaker: q.speaker || '', line: String(q.line) });
      }
    }
    const ms = momentsByCodeE.get(ep.code) || [];
    const res = deriveMajorLines({
      quotes: flatQ, plotParagraphs: plotParas,
      linkedNames: [...(fm.characters || []), ...(ep.guestCast || []).map((g) => g.character)],
      counts: countsByNameE,
      momentTexts: ms.flatMap((m) => [m.quote, m.note, m.characterNote].filter(Boolean)),
    });
    qTotal += res.totalQuotes;
    qEligible += res.eligible;
    qPlaced += res.placed.length;
    qUnplaced += res.unplaced.length;
    if (['S01E01', 'S05E11', 'S10E20'].includes(ep.code)) {
      detail[ep.code] = { events: events.length, quotes: res.totalQuotes, eligible: res.eligible, placed: res.placed.length, unplaced: res.unplaced.length };
    }
  }
  console.log(`Major events: ${evTotal} derived across ${evEpisodes} episodes (${Object.entries(kindCounts).map(([k, v]) => `${k} ${v}`).join(', ')}); ${evNone.length} episodes with no derivable major event, reported not padded: ${evNone.slice(0, 12).join(', ')}${evNone.length > 12 ? ', ...' : ''}.`);
  console.log(`Deaths parsed from library Fate statements: ${deathsE.length} (${deathsE.map((d) => `${d.name} @ ${d.code}`).join('; ')}).`);
  console.log(`Major lines: ${qTotal} attributed quotes, ${qEligible} eligible under the rules, ${qPlaced} placed as callouts, ${qUnplaced} selected but unplaced (Quotes section only). Spot checks: ${Object.entries(detail).map(([c, d]) => `${c} ${d.events} events, ${d.placed} of ${d.eligible} eligible lines placed`).join('; ')}.`);
} catch (e) {
  warns.push(`major events/lines validation failed: ${e.message}`);
}

// ---- Goa'uld language coverage ----
try {
  const gdir = path.join(root, 'src', 'data', 'goauld');
  const gfiles = new Map();
  if (existsSync(gdir)) {
    for (const name of readdirSync(gdir)) {
      if (!name.endsWith('.json')) continue;
      const g = JSON.parse(readFileSync(path.join(gdir, name), 'utf8'));
      if (g.code) gfiles.set(g.code, g);
    }
  }
  let withLines = 0, checkedNone = 0, unchecked = 0, totalLines = 0, translated = 0, noTranslation = 0;
  const uncheckedCodes = [];
  for (const e of [...exp.episodes.map((x) => x.code), 'MOVIE']) {
    const g = gfiles.get(e);
    if (!g || !g.checked) { unchecked++; uncheckedCodes.push(e); continue; }
    if (Array.isArray(g.lines) && g.lines.length > 0) {
      withLines++;
      totalLines += g.lines.length;
      for (const l of g.lines) { if (l.translation) translated++; else noTranslation++; }
    } else checkedNone++;
  }
  console.log(`Goa'uld: ${withLines} units with lines (${totalLines} lines: ${translated} with a sourced translation, ${noTranslation} with no published translation), ${checkedNone} checked with none spoken, ${unchecked} not yet checked.`);
  const s1 = gfiles.get('S01E01');
  if (!s1 || !Array.isArray(s1.lines) || s1.lines.length < 20) warns.push('GOAULD: S01E01 must carry its complete verified line set (at least 20 lines).');
  let untimed = 0, unanchored = 0;
  for (const [code, g] of gfiles) {
    if (!Array.isArray(g.lines)) continue;
    for (const l of g.lines) {
      if (typeof l.time !== 'number' || !l.timeBasis) untimed++;
      if (l.para === null || l.para === undefined) unanchored++;
    }
  }
  console.log(`Goa'uld times: ${untimed} lines missing a time, ${unanchored} lines without an inline plot position (scenes beyond the episode plot text).`);
  if (untimed > 0) warns.push(`GOAULD: ${untimed} lines have no time (every line needs a subtitle or guide time).`);
  if (unchecked > 0) warns.push(`GOAULD: ${unchecked} units not yet checked: ${uncheckedCodes.slice(0, 12).join(', ')}${uncheckedCodes.length > 12 ? ', ...' : ''}`);
} catch (e) {
  warns.push(`goauld validation failed: ${e.message}`);
}

// ---- References, memes, callbacks and production coverage ----
try {
  const rdir = path.join(root, 'src', 'data', 'references');
  const rfiles = new Map();
  if (existsSync(rdir)) {
    for (const name of readdirSync(rdir)) {
      if (!name.endsWith('.json')) continue;
      const r = JSON.parse(readFileSync(path.join(rdir, name), 'utf8'));
      if (r.code) rfiles.set(r.code, r);
    }
  }
  const allCodes = [...exp.episodes.map((x) => x.code), 'MOVIE'];
  const codeSet = new Set(allCodes);
  const paraCounts = new Map();
  for (const e of exp.episodes) {
    paraCounts.set(e.code, (e.longPlot || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).length);
  }
  {
    const movieV2 = JSON.parse(readFileSync(path.join(root, 'src/data/movie.json'), 'utf8'));
    paraCounts.set('MOVIE', (movieV2.longPlot || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).length);
  }
  let rChecked = 0, rUnchecked = 0, rRefs = 0, rMemes = 0, rCallbacks = 0, rRejected = 0;
  let rNoRefs = 0, rNoMemes = 0, rNoCallbacks = 0;
  const kindCounts = new Map();
  const prodCounts = { locations: 0, goofs: 0, commentary: 0, broadcast: 0, homeMedia: 0, explainers: 0 };
  const uncheckedRefs = [];
  let dashHits = 0, badLater = 0, badPara = 0;
  for (const code of allCodes) {
    const r = rfiles.get(code);
    if (!r || !r.checked) { rUnchecked++; uncheckedRefs.push(code); continue; }
    rChecked++;
    const refs = Array.isArray(r.references) ? r.references : [];
    const memes = Array.isArray(r.memes) ? r.memes : [];
    const cbs = Array.isArray(r.callbacks) ? r.callbacks : [];
    rRefs += refs.length; rMemes += memes.length; rCallbacks += cbs.length;
    rRejected += Array.isArray(r.rejected) ? r.rejected.length : 0;
    if (!refs.length) rNoRefs++;
    if (!memes.length) rNoMemes++;
    if (!cbs.length) rNoCallbacks++;
    for (const x of refs) kindCounts.set(x.kind || 'unspecified', (kindCounts.get(x.kind || 'unspecified') || 0) + 1);
    const prod = r.production || {};
    for (const k of Object.keys(prodCounts)) if (Array.isArray(prod[k])) prodCounts[k] += prod[k].length;
    const raw = JSON.stringify(r);
    if (/[—–]/.test(raw)) dashHits++;
    for (const x of [...refs, ...memes, ...cbs]) {
      if (typeof x.para === 'number' && x.para >= (paraCounts.get(code) || 0)) badPara++;
    }
    for (const cb of cbs) if (!codeSet.has(cb.laterCode)) badLater++;
  }
  console.log(`References: ${rChecked} units checked, ${rUnchecked} not yet checked. ${rRefs} references (${[...kindCounts.entries()].map(([k, v]) => `${k} ${v}`).join(', ')}), ${rNoRefs} units with none documented.`);
  console.log(`Memes: ${rMemes} documented, ${rNoMemes} units with none. Callbacks: ${rCallbacks}, ${rNoCallbacks} units with none. Rejected candidates logged: ${rRejected}.`);
  console.log(`Production: locations ${prodCounts.locations}, broadcast ${prodCounts.broadcast}, commentary ${prodCounts.commentary}, home media ${prodCounts.homeMedia}, goofs ${prodCounts.goofs}, explainers ${prodCounts.explainers}.`);
  if (rUnchecked > 0) warns.push(`REFERENCES: ${rUnchecked} units not yet checked: ${uncheckedRefs.slice(0, 12).join(', ')}${uncheckedRefs.length > 12 ? ', ...' : ''}`);
  if (dashHits > 0) warns.push(`REFERENCES: ${dashHits} data files contain an em or en dash.`);
  if (badLater > 0) warns.push(`REFERENCES: ${badLater} callbacks name a laterCode that is not a real episode.`);
  if (badPara > 0) warns.push(`REFERENCES: ${badPara} entries anchor to a paragraph past the end of the plot text (use para null with a scene label).`);
} catch (e) {
  warns.push(`references validation failed: ${e.message}`);
}

// ---- Before You Watch briefing coverage ----
try {
  const bCtx = buildBriefingContext(exp);
  const movieV = JSON.parse(readFileSync(path.join(root, 'src/data/movie.json'), 'utf8'));
  setMovieSummary(bCtx, movieV.summary);
  const libByNameB = new Map((exp.library || []).map((l) => [l.name, l]));
  const libBySlugB = new Map((exp.library || []).map((l) => [l.slug, l]));
  const countsB = new Map();
  for (const name of readdirSync(libDir)) {
    if (!name.endsWith('.md')) continue;
    const fm = parseFrontmatter(path.join(libDir, name));
    if (fm.slug) countsB.set(fm.slug, fm.episodeCount || 0);
  }
  const seasonTotalsB = new Map();
  for (const e of exp.episodes) seasonTotalsB.set(e.season, (seasonTotalsB.get(e.season) || 0) + 1);
  let bCold = 0, bCatch = 0, bWatchEps = 0, bWatchLines = 0, bMotivEps = 0, bMotivLines = 0, bMusicDoc = 0;
  const bNoCold = [], bNoCatch = [], bLeaks = [];
  const checkBriefing = (input, epLike) => {
    const b = buildBriefing({
      ...input,
      rating: epLike.tvmazeRating || 0, season: epLike.season || 0, number: epLike.number || 0,
      seasonTotal: seasonTotalsB.get(epLike.season) || 1,
      guestNames: (epLike.guestCast || []).map((g) => g.character),
    }, bCtx);
    if (b.coldOpen.happening) bCold++; else bNoCold.push(epLike.code);
    if (b.catchUp.opener || b.catchUp.items.length) bCatch++; else bNoCatch.push(epLike.code);
    if (b.oneToWatch.watch.length) { bWatchEps++; bWatchLines += b.oneToWatch.watch.length; }
    if (b.motivations.length) { bMotivEps++; bMotivLines += b.motivations.length; }
    if (b.music.credit || b.music.notes.length) bMusicDoc++;
    // Leak guard: catch-up text must never cite an episode that comes
    // after this one in series order.
    const myIdx = bCtx.idx.get(epLike.code) ?? 0;
    for (const it of b.catchUp.items) {
      for (const m of String(it.text).matchAll(/S\d{2}E\d{2}/g)) {
        if ((bCtx.idx.get(m[0]) ?? -1) > myIdx) bLeaks.push(`${epLike.code} catch-up cites later episode ${m[0]}`);
      }
    }
    return b;
  };
  for (const ep of exp.episodes) {
    const fm = epFmByCode.get(ep.code) || {};
    const input = assemblePromptInput({ fm, ep, questions: questions[ep.code] || [], libByName: libByNameB, libBySlug: libBySlugB, countsBySlug: countsB, context: 'sheet' });
    checkBriefing(input, ep);
  }
  const movieFmB = { code: 'MOVIE', characters: movieV.characters, planet: movieV.planets, races: movieV.races, technology: movieV.technology, arc: movieV.arcs };
  const movieEpB = {
    code: 'MOVIE', title: movieV.title, summary: movieV.summary, longPlot: movieV.longPlot,
    quotes: movieV.quotes, guestCast: movieV.cast.map((c) => ({ character: c.character, actor: c.actor })),
    season: 0, number: 0, tvmazeRating: 0,
  };
  const movieInputB = assemblePromptInput({ fm: movieFmB, ep: movieEpB, questions: questions['MOVIE'] || [], libByName: libByNameB, libBySlug: libBySlugB, countsBySlug: countsB, context: 'sheet' });
  movieInputB.plotParagraphs = cleanPlotParagraphs(movieV.longPlot);
  checkBriefing(movieInputB, movieEpB);
  const totalUnits = exp.episodes.length + 1;
  const documented = Object.keys(musicEpisodeNotes).length;
  console.log(`Briefing: cold open on ${bCold} of ${totalUnits} units, catch-up on ${bCatch}, one to watch on ${bWatchEps} episodes (${bWatchLines} flags), motivations on ${bMotivEps} episodes (${bMotivLines} lines), music documented for ${bMusicDoc} units (${documented} entries in music.json) and the series default line on the other ${totalUnits - bMusicDoc}.`);
  if (bNoCold.length) warns.push(`BRIEFING: units with no cold open: ${bNoCold.join(', ')}`);
  if (bNoCatch.length) warns.push(`BRIEFING: units with no catch-up: ${bNoCatch.join(', ')}`);
  if (bLeaks.length) warns.push(`BRIEFING SPOILER LEAKS: ${bLeaks.slice(0, 6).join('; ')}`);
} catch (e) {
  warns.push(`briefing validation failed: ${e.message}`);
}

// ---- The Movie (1994 film, reported separately from the 213) ----
{
  const movie = JSON.parse(readFileSync(path.join(root, 'src/data/movie.json'), 'utf8'));
  const fm = {
    code: 'MOVIE', characters: movie.characters, planet: movie.planets,
    races: movie.races, technology: movie.technology, arc: movie.arcs,
  };
  const ep = {
    code: 'MOVIE', title: movie.title, summary: movie.summary, longPlot: movie.longPlot,
    quotes: movie.quotes, trivia: movie.trivia.join('\n'),
    guestCast: movie.cast.map((c) => ({ character: c.character, actor: c.actor })),
  };
  const libByNameM = new Map((exp.library || []).map((l) => [l.name, l]));
  const libBySlugM = new Map((exp.library || []).map((l) => [l.slug, l]));
  const input = assemblePromptInput({
    fm, ep, questions: questions['MOVIE'] || [], libByName: libByNameM, libBySlug: libBySlugM, countsBySlug: new Map(), context: 'site',
  });
  input.plotParagraphs = cleanPlotParagraphs(movie.longPlot);
  const explained = buildExplainedPlot(input, (name) => libByNameM.get(name) || null);
  const ai = buildAiPrompts(input);
  const problems = [];
  if (!explained || explained.parts.length < 4) problems.push('explained plot missing or too short');
  if (!ai.scene.prompt) problems.push('no scene prompt');
  if (ai.characters.length < 1) problems.push('no character prompts');
  if (!ai.map || !ai.map.prompt) problems.push('no map prompt');
  else if (!ai.map.prompt.includes('gate address')) problems.push('map prompt does not use the gate address');
  if (!ai.notebook || !ai.notebook.prompt) problems.push('no NotebookLM deck prompt');
  if (!ai.audio.prompt || !ai.video.prompt) problems.push('audio or video overview prompt missing');
  if (!ai.shorts.recap.prompt || !ai.shorts.moment.prompt) problems.push('shorts pack incomplete');
  if ((questions['MOVIE'] || []).length !== 3) problems.push('study questions are not 3');
  if (movie.quotes.length < 3) problems.push('fewer than 3 verified quotes');
  if (problems.length > 0) warns.push(`Movie: ${problems.join('; ')}`);
  console.log(
    `Movie: Stargate (1994) covered separately from the 213 episodes: ${explained ? explained.parts.length : 0} explained parts, ` +
    `${ai.characters.length} character prompts, ${movie.quotes.length} quotes, ${movie.trivia.length} trivia items.`
  );
}

// Character faces: every character library entry must have an image file.
try {
  const faces = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'character-faces.json'), 'utf8'));
  const charSlugs = [];
  const libDir2 = path.join(root, 'src', 'content', 'library');
  for (const name of readdirSync(libDir2)) {
    if (!name.endsWith('.md')) continue;
    const text = readFileSync(path.join(libDir2, name), 'utf8');
    if (/^category:\s*"?character"?/m.test(text)) {
      const m = text.match(/^slug:\s*"?([^"\n]+)"?/m);
      if (m) charSlugs.push(m[1].trim());
    }
  }
  let real = 0, ph = 0;
  const missingFaces = [];
  for (const slug of charSlugs) {
    const f = faces[slug];
    if (!f) { missingFaces.push(slug); continue; }
    if (f.placeholder) {
      if (!f.file || !existsSync(path.join(root, 'public', f.file))) { missingFaces.push(slug); continue; }
      ph++;
    } else {
      // Real faces are served from their recorded TVMaze source URL, the
      // same way episode stills are served; the downloaded master stays in
      // the working tree at localFile.
      if (!f.file || !/^https:\/\/static\.tvmaze\.com\//.test(f.file) || !f.source) { missingFaces.push(slug); continue; }
      real++;
    }
  }
  console.log(`Character faces: ${real} real TVMaze faces and ${ph} designed placeholder(s) across ${charSlugs.length} character entries.`);
  if (missingFaces.length) warns.push(`CHARACTER FACES: entries with no face image file: ${missingFaces.join(', ')}`);
} catch (e) {
  warns.push(`character faces validation failed: ${e.message}`);
}

console.log(`Transcripts: ${direct} direct transcript links and ${fb} episode page fallbacks across ${exp.episodes.length} episodes (Stargate Wiki).`);
  if (missingTr.length) warns.push(`episodes with no transcript entry: ${missingTr.join(', ')}`);
  let chunkTotal = 0;
  for (const ep of exp.episodes) {
    const n = cleanPlotParagraphs(ep.longPlot || '').length;
    chunkTotal += Math.ceil(n / 4);
  }
  console.log(`Plot timings: time chips on all ${chunkTotal} plot chunks across ${exp.episodes.length} episodes.`);
  {
    const tdir = path.join(root, 'src', 'data', 'timings');
    const anchored = existsSync(tdir) ? readdirSync(tdir).filter((n) => /^S\d{2}E\d{2}\.json$/.test(n)).length : 0;
    console.log(`Plot timings anchored vs estimated: ${anchored} episodes subtitle anchored, ${exp.episodes.length - anchored} episodes on estimates.`);
    // Per-episode beat audit for every timings override (subtitle anchoring
    // rollout): counts of subtitle matched, scene anchored and Estimate
    // beats, plus anchored part boundaries, with series totals.
    if (existsSync(tdir)) {
      let tSub = 0, tScene = 0, tEst = 0, tBound = 0, tBoundTot = 0;
      for (const name of readdirSync(tdir).filter((n) => /^(S\d{2}E\d{2}|MOVIE)\.json$/.test(n)).sort()) {
        try {
          const t = JSON.parse(readFileSync(path.join(tdir, name), 'utf8'));
          if (!Array.isArray(t.paraBasis) || !Array.isArray(t.chunks)) {
            warns.push(`TIMINGS: ${name} override lacks paraBasis or chunks; beat markers cannot be audited.`);
            continue;
          }
          const c = { subtitle: 0, scene: 0, estimate: 0 };
          for (const b of t.paraBasis) c[b] = (c[b] || 0) + 1;
          const bound = t.chunks.filter((ch, ci) => t.paraBasis[ci * 4] !== 'estimate').length;
          tSub += c.subtitle || 0; tScene += c.scene || 0; tEst += c.estimate || 0;
          tBound += bound; tBoundTot += t.chunks.length;
          console.log(`Beat audit ${name.replace('.json', '')}: ${t.paraBasis.length} beats, ${c.subtitle || 0} subtitle matched, ${c.scene || 0} scene anchored, ${c.estimate || 0} labelled Estimate; part boundaries anchored ${bound}/${t.chunks.length}.`);
        } catch (e) {
          warns.push(`TIMINGS: beat audit failed for ${name}: ${e.message}`);
        }
      }
      console.log(`Beat audit totals (anchored episodes): ${tSub + tScene + tEst} beats, ${tSub} subtitle matched, ${tScene} scene anchored, ${tEst} labelled Estimate; part boundaries anchored ${tBound}/${tBoundTot}.`);
    }
    // Goa'uld line times: how many carry a subtitle basis after the rollout.
    {
      const gdir = path.join(root, 'src', 'data', 'goauld');
      if (existsSync(gdir)) {
        let gSub = 0, gGuide = 0;
        for (const name of readdirSync(gdir).filter((n) => n.endsWith('.json'))) {
          try {
            const g = JSON.parse(readFileSync(path.join(gdir, name), 'utf8'));
            for (const l of g.lines || []) {
              if (l.timeBasis === 'subtitle') gSub += 1; else gGuide += 1;
            }
          } catch (e) { /* goauld validation reports parse errors elsewhere */ }
        }
        console.log(`Goa'uld line times: ${gSub} subtitle anchored, ${gGuide} on guide estimates.`);
      }
    }
    try {
      const s1t = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'timings', 'S01E01.json'), 'utf8'));
      if (Array.isArray(s1t.paraBasis)) {
        const counts = {};
        for (const b of s1t.paraBasis) counts[b] = (counts[b] || 0) + 1;
        console.log(`S01E01 beat markers: ${s1t.paraBasis.length} beats, ${counts.subtitle || 0} subtitle matched, ${counts.scene || 0} scene anchored, ${counts.estimate || 0} labelled Estimate on the marker.`);
      } else {
        warns.push('TIMINGS: S01E01 override has no paraBasis array; beat markers cannot be audited.');
      }
    } catch (e) {
      warns.push(`TIMINGS: S01E01 beat audit failed: ${e.message}`);
    }
  }
} catch (e) {
  warns.push(`transcript/timing validation failed: ${e.message}`);
}

// Character moments collection: the library character pages collect the
// episode moments data (kind "character"/"both"). Every collected moment
// must resolve to a library character entry of the same name, carry its
// trait note, and point at an episode in that character's own Episodes
// list; any mismatch is a failure, because the library section is a
// collection view of the same records.
{
  const mdir = path.join(root, 'src', 'data', 'moments');
  const files = existsSync(mdir)
    ? readdirSync(mdir).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(readFileSync(path.join(mdir, n), 'utf8')))
    : [];
  const collected = collectCharacterMoments(files);
  const charByName = new Map();
  for (const name of readdirSync(path.join(root, 'src', 'content', 'library')).filter((n) => n.endsWith('.md'))) {
    const text = readFileSync(path.join(root, 'src', 'content', 'library', name), 'utf8');
    const fm = text.split('---')[1] || '';
    if (!/category: "character"/.test(fm)) continue;
    const nm = (fm.match(/name: "(.*)"/) || [])[1];
    const eps = new Set([...text.matchAll(/S\d{2}E\d{2}/g)].map((m) => m[0]));
    if (nm) charByName.set(nm, eps);
  }
  let total = 0;
  for (const [speaker, list] of collected) {
    total += list.length;
    const eps = charByName.get(speaker);
    if (!eps) {
      fails.push(`CHARACTER MOMENTS: speaker "${speaker}" has character moments but no library character entry of that name.`);
      continue;
    }
    for (const rec of list) {
      if (!rec.note) fails.push(`CHARACTER MOMENTS: ${speaker} moment in ${rec.code} carries no trait note.`);
      if (!eps.has(rec.code)) fails.push(`CHARACTER MOMENTS: ${speaker} moment in ${rec.code}, but that episode is not in the character's library Episodes list.`);
    }
  }
  console.log(`Character moments: ${total} collected across ${collected.size} characters (library collection view verified against the episode moments data).`);
}

console.log(`Library: ${seenNames.size} entries, ${zero.length} with zero links.`);
for (const w of warns) console.log(`VALIDATION WARNING: ${w}`);
for (const f of fails) console.log(`VALIDATION FAILURE: ${f}`);
if (fails.length) {
  console.error(`Validation FAILED with ${fails.length} failure(s). Build stopped.`);
  process.exit(1);
}
console.log(`Validation passed with ${warns.length} warning(s).`);
