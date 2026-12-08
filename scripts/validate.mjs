// Build-time validation for The Stargate SG-1 Companion.
// FAILS the build on: missing episode sections, duplicate library entries,
// missing questions data, or the fixed arc-name regression.
// WARNS loudly on: truncated plots in the source data, and library entries
// with zero episode links (suppressed from public pages until linked).
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAiPrompts, assemblePromptInput } from '../src/lib/prompts.mjs';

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
console.log(`Library: ${seenNames.size} entries, ${zero.length} with zero links.`);
for (const w of warns) console.log(`VALIDATION WARNING: ${w}`);
for (const f of fails) console.log(`VALIDATION FAILURE: ${f}`);
if (fails.length) {
  console.error(`Validation FAILED with ${fails.length} failure(s). Build stopped.`);
  process.exit(1);
}
console.log(`Validation passed with ${warns.length} warning(s).`);
