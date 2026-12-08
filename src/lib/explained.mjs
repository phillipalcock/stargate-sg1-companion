// Explained plot generator, shared by the episode pages, the downloads
// generator and the validator.
//
// Phil's template (from his hand-built S01E01 Part 1 exemplar):
//   - every plot part gets a real scene title,
//   - bold sub-headings where time, place or focus shifts,
//   - bullets with bold lead labels instead of prose paragraphs,
//   - key terms defined in plain words at first use in the episode,
//   - characters introduced with name plus role at first mention,
//   - cause and effect surfaced where the source text states it.
// Nothing is invented: titles, headings, leads, definitions and roles
// all derive from the episode's plot text, its library links and the
// library descriptions. Text that cannot be labelled cleanly is kept
// as a plain bullet and counted in the stats, never dressed up.

import { EXPLAINED_OVERRIDES } from './explained-overrides.mjs';

const VERBS = new Set([
  'is', 'are', 'was', 'were', 'has', 'have', 'had', 'will', 'would', 'can',
  'could', 'begins', 'begin', 'goes', 'go', 'comes', 'come', 'takes', 'take',
  'makes', 'make', 'tells', 'tell', 'says', 'say', 'asks', 'ask', 'finds',
  'find', 'sees', 'see', 'leads', 'lead', 'returns', 'return', 'arrives',
  'arrive', 'leaves', 'leave', 'enters', 'enter', 'stands', 'stand', 'sits',
  'sit', 'looks', 'look', 'turns', 'turn', 'tries', 'try', 'uses', 'use',
  'opens', 'open', 'activates', 'discovers', 'reveals', 'explains', 'shows',
  'show', 'watches', 'watch', 'moves', 'move', 'starts', 'start', 'agrees',
  'decides', 'orders', 'refuses', 'offers', 'warns', 'learns', 'realises',
  'realizes', 'knows', 'know', 'believes', 'works', 'work', 'travels',
  'travel', 'gates', 'gate', 'meets', 'meet', 'speaks', 'speak', 'talks',
]);

const TITLE_RULES = [
  [/\b(stargate|gate) (activates|activation|opens|engages)\b|incoming wormhole|wormhole (opens|forms|engages)/i, 'The Gate Activates'],
  [/\bcaptured\b|\btaken prisoner\b|locked in (a|the) (cell|prison)|held (captive|prisoner)/i, 'Captured'],
  [/\bescapes?\b|\bescape attempt\b|breaks free|flees\b|on the run\b/i, 'The Escape'],
  [/\bambush\b|\bfirefight\b|under fire|opens fire|attack(s|ed)? (the|on) (base|sgc|team|village)/i, 'Under Attack'],
  [/\breturns? to (earth|the sgc|cheyenne|stargate command)\b|back (on earth|at the sgc|at stargate command)/i, 'Back at the SGC'],
  [/\btrial\b|\baccused\b|\bjudged\b|\bsentenced\b/i, 'On Trial'],
  [/\bwedding\b|\bmarries\b|\bmarried\b/i, 'A Wedding'],
  [/\bdream(s|ing)?\b|\bvision(s)?\b|\bhallucinat/i, 'Visions and Dreams'],
  [/\bnegotiat|\btreaty\b|\balliance\b/i, 'Negotiations'],
  [/\bsurgery\b|\binfirmary\b|\boperated on\b/i, 'In the Infirmary'],
  [/\bdiscovers? that\b|\brealis|\brealiz|\bfinds out\b|\blearns that\b/i, 'A Discovery'],
  [/\bis killed\b|\bare killed\b|\bdies\b|\bdeath of\b/i, 'Loss'],
  [/\barrives? (on|at|in)\b|\breach(es)? the\b|\bsteps? (out|through|onto)\b/i, 'Arrival'],
  [/\bplan(s|ned)? to\b|\bdecides to\b|\bagrees to\b|\bmission to\b/i, 'The Plan'],
];

function firstSentence(text) {
  const m = String(text || '').match(/^[^.!?]+[.!?]/);
  return (m ? m[0] : String(text || '')).trim();
}

function trimDefinition(desc) {
  let s = firstSentence(desc).replace(/[.!?]$/, '');
  const words = s.split(/\s+/);
  if (words.length <= 26) return s;
  // Cut at the last comma at or after word 8 and before word 26.
  let cut = -1;
  let count = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ' ') count++;
    if (s[i] === ',' && count >= 8 && count <= 25) cut = i;
    if (count > 26) break;
  }
  if (cut > 0) return s.slice(0, cut);
  return words.slice(0, 26).join(' ');
}

function roleFromDescription(name, desc) {
  if (!desc) return null;
  const s = firstSentence(desc);
  // Description usually opens "Name, role, ...": take the segment after
  // the first comma when the opening segment names the character.
  const parts = s.split(',').map((x) => x.trim());
  if (parts.length < 2) return null;
  const opening = parts[0].toLowerCase().replace(/^(dr|col|colonel|major|captain|lt|sgt|general|doctor)\.?\s+/, '');
  const surname = name.split(/\s+/).pop().toLowerCase();
  if (!opening.includes(surname) && !opening.includes(name.toLowerCase())) return null;
  const role = parts[1].replace(/[.!?]$/, '');
  const w = role.split(/\s+/).length;
  if (w < 2 || w > 10) return null;
  if (/\d/.test(role)) return null;
  return role;
}

const ABBREV = ['Dr', 'Mr', 'Mrs', 'Ms', 'Col', 'Sgt', 'Lt', 'Gen', 'Capt', 'St'];
function splitSentences(text) {
  let t = String(text);
  for (const a of ABBREV) t = t.split(`${a}.`).join(`${a}§`);
  const parts = t.match(/[^.!?]+[.!?]+["']?\s*|[^.!?]+$/g) || [t];
  return parts.map((p) => p.split('§').join('.').trim()).filter(Boolean);
}

function headingForParagraph(p) {
  const t = p.trim();
  let m = t.match(/^Meanwhile\b/);
  if (m) return 'Meanwhile';
  m = t.match(/^Back (at|on|in) ([A-Z][A-Za-z'’ -]{2,28}?)(,|\.)/);
  if (m) return `Back ${m[1]} ${m[2].trim()}`;
  m = t.match(/^(On|In|At|Aboard|Inside|Outside) ([A-Z][A-Za-z'’ -]{2,28}?)(,|\.)/);
  if (m) {
    const h = `${m[1]} ${m[2].trim()}`;
    if (h.split(/\s+/).length <= 6 && !/\b(is|are|was|were|the team|sg-1)\b/i.test(h)) return h;
    return null;
  }
  m = t.match(/^(Later that day|The next day|The following day|The following morning|That night|Hours later|Days later|Later)\b/);
  if (m) return m[1];
  return null;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Remove the first n words from a markdown string, skipping ** markers.
function stripLeadingWords(md, n) {
  let words = 0;
  let i = 0;
  let out = '';
  let inWord = false;
  while (i < md.length && words < n) {
    if (md.startsWith('**', i)) { out += '**'; i += 2; continue; }
    const ch = md[i];
    if (/\s/.test(ch)) {
      if (inWord) { words++; inWord = false; if (words >= n) { i++; break; } }
      out += ch; i++;
    } else {
      inWord = true; out += ch; i++;
    }
  }
  if (inWord) words++;
  // Rebuild: drop everything up to the end of word n, keep the rest clean.
  let rest = md.slice(i).replace(/^\s+/, '');
  // If the kept head contained an opening ** without its close in the
  // removed part, drop stray markers at the start of the remainder.
  rest = rest.replace(/^\*\*/, '');
  return rest;
}

const LEAD_STOPWORDS = new Set([
  'as', 'when', 'while', 'after', 'before', 'then', 'however', 'despite',
  'once', 'with', 'in', 'on', 'at', 'but', 'and', 'so', 'if', 'although',
  'just', 'meanwhile', 'later', 'suddenly', 'finally', 'eventually',
  'unfortunately', 'fortunately', 'instead', 'otherwise', 'there', 'here',
  'now', 'soon', 'back', 'over', 'under', 'through', 'during',
  'it', 'he', 'she', 'they', 'we', 'this', 'that', 'there', 'here',
]);
const LEAD_ADVERBS = new Set(['soon', 'then', 'now', 'later', 'also', 'just', 'eventually', 'finally']);

function leadIsClean(lead) {
  if (!lead || lead.length > 42) return false;
  if (/,/.test(lead)) return false; // internal comma means a clause, not a label
  const first = lead.split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, '');
  if (LEAD_STOPWORDS.has(first)) return false;
  return true;
}

function extractLead(bulletMd, entityNames) {
  const plain = bulletMd.replace(/\*\*/g, '');
  if (/^Because\b/.test(plain)) return { lead: 'Why', text: bulletMd };
  if (/^(As a result|Therefore|In response)\b/.test(plain)) return { lead: 'Result', text: bulletMd };
  const words = plain.split(/\s+/);
  // Starts with a known entity name (longest first).
  for (const name of entityNames) {
    if (!leadIsClean(name)) continue;
    if (plain.startsWith(name) && (plain.length === name.length || /[\s,]/.test(plain[name.length]))) {
      const n = name.split(/\s+/).length;
      const rest = stripLeadingWords(bulletMd, n);
      if (rest.length > 10) return { lead: name, text: rest.replace(/^,\s*/, '') };
    }
  }
  // Article + noun phrase up to a verb.
  if (/^(The|A|An)$/.test(words[0] || '')) {
    for (let i = 2; i <= Math.min(5, words.length - 1); i++) {
      const w = (words[i] || '').toLowerCase().replace(/[^a-z]/g, '');
      if (VERBS.has(w)) {
        const lead = words.slice(0, i).join(' ').replace(/[,:;]$/, '');
        if (leadIsClean(lead)) {
          const rest = stripLeadingWords(bulletMd, i);
          if (rest.length > 10) return { lead, text: rest };
        }
        break;
      }
    }
  }
  // Capitalised subject up to a verb.
  if (/^[A-Z]/.test(plain) && !LEAD_STOPWORDS.has((words[0] || '').toLowerCase().replace(/[^a-z]/g, ''))) {
    for (let i = 1; i <= Math.min(4, words.length - 1); i++) {
      const w = (words[i] || '').toLowerCase().replace(/[^a-z]/g, '');
      if (VERBS.has(w)) {
        let leadWords = words.slice(0, i);
        while (leadWords.length > 1 && LEAD_ADVERBS.has(leadWords[leadWords.length - 1].toLowerCase().replace(/[^a-z]/g, ''))) {
          leadWords = leadWords.slice(0, -1);
        }
        const lead = leadWords.join(' ').replace(/[,:;]$/, '');
        if (leadIsClean(lead)) {
          const rest = stripLeadingWords(bulletMd, leadWords.length);
          if (rest.length > 10) return { lead, text: rest };
        }
        break;
      }
    }
  }
  return { lead: null, text: bulletMd };
}

function partTitle(chunkText, chunkParas, planetsInChunk, isFirst) {
  for (const [re, title] of TITLE_RULES) {
    if (re.test(chunkText)) return { title, source: 'rule' };
  }
  if (isFirst && /\b(movie|film)\b/i.test(chunkText) && /\b(year|before)\b/i.test(chunkText)) {
    return { title: 'Before the Show', source: 'rule' };
  }
  if (planetsInChunk.length) return { title: `On ${planetsInChunk[0]}`, source: 'entity' };
  const first = splitSentences(chunkParas[0] || '')[0] || '';
  let head = first.split(',')[0].trim();
  const hw = head.split(/\s+/);
  if (hw.length > 7) head = hw.slice(0, 7).join(' ');
  head = head.replace(/[.!?]$/, '');
  if (head.length >= 8) return { title: head, source: 'headline' };
  return { title: 'The Story Continues', source: 'headline' };
}

// input: the assemblePromptInput output for the episode.
// libLookup(name) -> { description, category } | null (library data).
export function buildExplainedPlot(input, libLookup) {
  const paragraphs = (input.plotParagraphs || []).map((p) => {
    let t = String(p);
    // Wiki image captions leave fragments like "is destroyed]]" at the
    // start of a paragraph when the image markup was stripped earlier.
    t = t.replace(/^[^.!?]*\]\]\s*/, '');
    t = t.replace(/\[\[|\]\]/g, '');
    return t.trim();
  }).filter(Boolean);
  if (!paragraphs.length) return null;
  const stats = {
    parts: 0, bullets: 0, bulletsWithLead: 0, definitions: 0, intros: 0,
    groupsWithHeadings: 0, titles: { rule: 0, entity: 0, headline: 0, override: 0 },
  };

  // Annotation targets: terms (linked library names with descriptions)
  // and characters (with a role from their library description).
  const terms = [];
  const seenTermNames = new Set();
  const addTerm = (name) => {
    if (!name || seenTermNames.has(name)) return;
    const lib = libLookup ? libLookup(name) : null;
    if (lib && lib.description && lib.category !== 'character') {
      terms.push({ name, definition: trimDefinition(lib.description) });
      seenTermNames.add(name);
    }
  };
  for (const p of input.planets || []) addTerm(p.name);
  for (const r of input.races || []) addTerm(r.name);
  for (const t of input.technology || []) addTerm(t);
  for (const c of input.concepts || []) addTerm(c);
  addTerm('Stargate');

  const chars = [];
  const surnameCount = new Map();
  const firstCount = new Map();
  const charNames = (input.characters || []).map((c) => c.name);
  for (const n of charNames) {
    const sn = n.split(/\s+/).pop();
    surnameCount.set(sn, (surnameCount.get(sn) || 0) + 1);
    const fn = n.split(/\s+/)[0];
    firstCount.set(fn, (firstCount.get(fn) || 0) + 1);
  }
  for (const c of input.characters || []) {
    const lib = libLookup ? libLookup(c.name) : null;
    const desc = (lib && lib.description) || c.description || '';
    const forms = [c.name];
    const sn = c.name.split(/\s+/).pop();
    if (sn && sn !== c.name && sn.length >= 4 && surnameCount.get(sn) === 1) forms.push(sn);
    // The prose usually calls regulars by first name (Daniel, Jack, Sam):
    // use it as a match form when it is unique among this episode's cast.
    const fn = c.name.split(/\s+/)[0];
    if (fn && fn !== c.name && fn.length >= 3 && /^[A-Z][a-z]+$/.test(fn) && firstCount.get(fn) === 1) forms.push(fn);
    chars.push({ name: c.name, forms, role: roleFromDescription(c.name, desc) });
  }
  const entityNames = [
    ...chars.flatMap((c) => c.forms),
    ...(input.planets || []).map((p) => p.name),
    'SG-1', 'SGC', 'Stargate Command',
  ].sort((a, b) => b.length - a.length);

  const annotatedTerms = new Set();
  const annotatedChars = new Set();
  function annotate(text) {
    const hits = [];
    for (const t of terms) {
      if (annotatedTerms.has(t.name)) continue;
      const re = t.name === 'Stargate'
        ? /\bStargate\b(?! Command)/
        : new RegExp(`\\b${escapeRe(t.name)}\\b`);
      const m = re.exec(text);
      if (m) hits.push({ index: m.index, len: m[0].length, kind: 'term', item: t, matched: m[0] });
    }
    for (const c of chars) {
      if (annotatedChars.has(c.name)) continue;
      for (const f of c.forms) {
        const re = new RegExp(`\\b${escapeRe(f)}\\b`);
        const m = re.exec(text);
        if (m) { hits.push({ index: m.index, len: m[0].length, kind: 'char', item: c, matched: m[0] }); break; }
      }
    }
    hits.sort((a, b) => b.index - a.index);
    let out = text;
    const usedSpans = [];
    for (const h of hits) {
      if (usedSpans.some(([a, b]) => h.index >= a && h.index < b)) continue;
      usedSpans.push([h.index, h.index + h.len]);
      if (h.kind === 'term') {
        out = `${out.slice(0, h.index)}**${h.matched}** (${h.item.definition})${out.slice(h.index + h.len)}`;
        annotatedTerms.add(h.item.name);
        stats.definitions++;
      } else {
        const role = h.item.role ? ` (${h.item.role})` : '';
        out = `${out.slice(0, h.index)}**${h.matched}**${role}${out.slice(h.index + h.len)}`;
        annotatedChars.add(h.item.name);
        stats.intros++;
      }
    }
    return out;
  }

  // Build raw bullets per chunk first (annotation afterwards, in order).
  const chunks = [];
  for (let i = 0; i < paragraphs.length; i += 4) chunks.push(paragraphs.slice(i, i + 4));
  const overrides = EXPLAINED_OVERRIDES[input.code] || {};

  const usedTitles = new Set();
  const parts = chunks.map((chunkParas, ci) => {
    const partNo = ci + 1;
    const ov = overrides[String(partNo)];
    if (ov) {
      stats.parts++;
      stats.titles.override++;
      const groups = ov.groups.map((g) => ({
        heading: g.heading || null,
        bullets: g.bullets.map((b) => {
          const m = b.match(/^\*\*(.+?):\*\*\s*(.*)$/s);
          stats.bullets++;
          if (m) { stats.bulletsWithLead++; return { lead: m[1], text: m[2], paraIndex: ci * 4 }; }
          return { lead: null, text: b, paraIndex: ci * 4 };
        }),
      }));
      stats.groupsWithHeadings += groups.filter((g) => g.heading).length;
      return { title: ov.title, titleSource: 'override', groups };
    }

    const chunkText = chunkParas.join(' ');
    const planetsInChunk = (input.planets || [])
      .map((p) => p.name)
      .filter((n) => chunkText.includes(n) && n !== 'Earth');
    let { title, source } = partTitle(chunkText, chunkParas, planetsInChunk, ci === 0);
    if (source === 'rule' && usedTitles.has(title)) {
      const fb = partTitle('', chunkParas, planetsInChunk, false);
      // partTitle with empty text skips the rules and uses entity/headline.
      title = fb.title; source = fb.source;
      stats.titles[source] = stats.titles[source]; // counted below
    }
    usedTitles.add(title);
    stats.titles[source]++;

    // Groups by paragraph shift markers.
    const groups = [];
    let current = null;
    chunkParas.forEach((p, j) => {
      const heading = headingForParagraph(p);
      if (!current || (heading && current.paras.length > 0)) {
        current = { heading: heading || null, paras: [] };
        groups.push(current);
      }
      current.paras.push({ text: p, paraIndex: ci * 4 + j });
    });

    const outGroups = groups.map((g) => {
      const bullets = [];
      for (const { text, paraIndex } of g.paras) {
        const wordCount = text.split(/\s+/).length;
        if (wordCount <= 55) {
          bullets.push({ raw: text, paraIndex });
        } else {
          const sentences = splitSentences(text);
          let buf = [];
          let bufWords = 0;
          const flush = () => {
            if (buf.length) bullets.push({ raw: buf.join(' '), paraIndex });
            buf = []; bufWords = 0;
          };
          for (const s of sentences) {
            const sw = s.split(/\s+/).length;
            if (buf.length && (buf.length >= 2 || bufWords + sw > 70)) flush();
            buf.push(s); bufWords += sw;
          }
          flush();
        }
      }
      return { heading: g.heading, bullets };
    });
    stats.groupsWithHeadings += outGroups.filter((g) => g.heading).length;

    // Annotate and extract leads in reading order.
    for (const g of outGroups) {
      g.bullets = g.bullets.map((b) => {
        const annotated = annotate(b.raw);
        const { lead, text } = extractLead(annotated, entityNames);
        stats.bullets++;
        if (lead) stats.bulletsWithLead++;
        return { lead, text, paraIndex: b.paraIndex };
      });
    }
    const flatBullets = outGroups.flatMap((g) => g.bullets);
    flatBullets.forEach((b, i) => {
      b.paraEnd = i === flatBullets.length - 1 || flatBullets[i + 1].paraIndex !== b.paraIndex;
    });
    stats.parts++;
    return { title, titleSource: source, groups: outGroups };
  });

  return { parts, stats };
}
