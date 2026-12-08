// Series-wide Major lines: derived from the episode's own attributed
// Quotes data (the same quotes the Quotes section prints), under rules
// stated here and in TRACKER.md so the selection is auditable:
//
//   R1 The quote has a named speaker who resolves to a character linked
//      to this episode (frontmatter characters or the curated guest
//      cast). Resolution is by full name, surname or first name, and an
//      ambiguous surface (a surname two linked characters share) does
//      not resolve. Unattributed lines and stage directions never
//      qualify.
//   R2 The quote is not already on the page as a hand-written moment
//      (Phil's flags and the S01E01 audit moments are authoritative and
//      untouched): a quote whose text appears in a moment's quote,
//      note or character note for this episode is excluded.
//   R3 Significance score: speaker weight (a series main, a library
//      character in 40 or more episodes: +3; a recurring character, 10
//      or more: +2; any other linked character: +1) plus length (90 or
//      more characters: +2; 45 to 89: +1). A quote needs a score of 4
//      or more, so a main speaking a substantive line, or a recurring
//      character speaking a long one. At most 3 major lines per
//      episode, at most 1 per plot paragraph.
//   R4 Placement: the winning paragraph must tie to the quote: it names
//      the speaker (surname or first name) and shares at least one
//      significant word with the line, or it shares at least three
//      significant words. Significant words are words of 5 or more
//      letters outside a small stopword set. A selected quote that
//      cannot be placed stays in the Quotes section only, and the
//      validator reports it as selected but unplaced.
//
// Nothing is written here: the quote, the speaker and the paragraph all
// come from the episode's own data.

const RANK = /^(Dr|Doctor|Colonel|Col|Major|Maj|Captain|Capt|General|Gen|Lieutenant|Lt|Sergeant|Sgt|Senator|Master|Agent|Professor|Mr|Mrs|Ms)\.?\s+/i;

export function cleanCharacterName(character) {
  let out = String(character || '').split(',')[0].trim();
  let prev = null;
  while (prev !== out) { prev = out; out = out.replace(RANK, '').trim(); }
  return out;
}

const STOP = new Set(('the a an and or of to in is it its he she they we you that this with for on are was were be been has have had not but as at by from his her their him them who what when where which while into about over after before between through during out again once just very can could will would should there here all any do does did than too').split(' '));

function significantWords(text) {
  return [...new Set(
    String(text || '').toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/)
      .filter((w) => w.length >= 5 && !STOP.has(w))
  )];
}

function normText(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// input: {
//   quotes: [{ speaker, line }],          // flat quotes for the episode
//   plotParagraphs: string[],
//   linkedNames: string[],                // characters + guest cast names
//   counts: Map|object name -> episodes,  // library episode counts
//   momentTexts: string[],                // moments quotes/notes (R2)
//   maxLines?: number,
// }
export function deriveMajorLines(input) {
  const paras = input.plotParagraphs || [];
  const counts = input.counts instanceof Map
    ? input.counts
    : new Map(Object.entries(input.counts || {}));

  // Resolve speaker surfaces to linked full names (R1).
  const linked = new Map(); // full name -> Set of surfaces (lowercase)
  for (const raw of input.linkedNames || []) {
    const full = cleanCharacterName(raw);
    if (!full || linked.has(full)) continue;
    const parts = full.split(/\s+/).filter(Boolean);
    const surfaces = new Set([full.toLowerCase()]);
    if (parts.length > 1) {
      surfaces.add(parts[parts.length - 1].toLowerCase());
      surfaces.add(parts[0].toLowerCase());
    }
    linked.set(full, surfaces);
  }
  const surfaceOwners = new Map(); // surface -> Set of full names
  for (const [full, surfaces] of linked) {
    for (const s of surfaces) {
      if (!surfaceOwners.has(s)) surfaceOwners.set(s, new Set());
      surfaceOwners.get(s).add(full);
    }
  }
  const resolveSpeaker = (speaker) => {
    const s = cleanCharacterName(speaker).toLowerCase();
    if (!s) return null;
    const owners = surfaceOwners.get(s);
    if (!owners || owners.size !== 1) return null;
    return [...owners][0];
  };

  const momentBlob = (input.momentTexts || []).map(normText).filter(Boolean);

  // Dedup identical lines, then score (R2, R3).
  const seen = new Set();
  const scored = [];
  let totalQuotes = 0;
  for (const q of input.quotes || []) {
    // A line that opens with a bracketed stage direction keeps only the
    // spoken words for the callout; the direction is not dialogue.
    const line = String(q.line || '').trim().replace(/^\([^)]*\)\s*/, '').trim();
    if (!line) continue;
    if (!q.speaker && line.startsWith('(')) continue;
    totalQuotes++;
    const key = normText(line);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const full = resolveSpeaker(q.speaker);
    if (!full) continue;
    if (momentBlob.some((m) => m.includes(key) || (key.length >= 40 && m.includes(key.slice(0, 40))))) continue;
    const count = counts.get(full) || 0;
    const speakerWeight = count >= 40 ? 3 : count >= 10 ? 2 : 1;
    const lengthWeight = line.length >= 90 ? 2 : line.length >= 45 ? 1 : 0;
    const score = speakerWeight + lengthWeight;
    if (score < 4) continue;
    scored.push({ speaker: full, quote: line, score });
  }
  scored.sort((a, b) => b.score - a.score || b.quote.length - a.quote.length);

  // Placement (R4).
  const maxLines = input.maxLines || 3;
  const usedParas = new Set();
  const placed = [];
  const unplaced = [];
  const lowerParas = paras.map((p) => String(p || '').toLowerCase());
  for (const cand of scored) {
    if (placed.length >= maxLines) { unplaced.push({ ...cand, reason: 'over the per-episode cap' }); continue; }
    const parts = cand.speaker.split(/\s+/).filter(Boolean);
    const surname = parts[parts.length - 1].toLowerCase();
    const first = parts[0].toLowerCase();
    const words = significantWords(cand.quote);
    let best = -1;
    let bestScore = -1;
    let bestKw = 0;
    let bestSpeaker = false;
    lowerParas.forEach((lp, i) => {
      if (usedParas.has(i)) return;
      const speakerHit = lp.includes(surname) || lp.includes(first);
      let kw = 0;
      for (const w of words) if (lp.includes(w)) kw++;
      const sc = (speakerHit ? 3 : 0) + Math.min(kw, 4);
      if (sc > bestScore) { bestScore = sc; best = i; bestKw = kw; bestSpeaker = speakerHit; }
    });
    if (best >= 0 && ((bestSpeaker && bestKw >= 1) || bestKw >= 3)) {
      usedParas.add(best);
      placed.push({ para: best, speaker: cand.speaker, quote: cand.quote, score: cand.score });
    } else {
      unplaced.push({ ...cand, reason: 'no plot paragraph ties to the line' });
    }
  }
  placed.sort((a, b) => a.para - b.para);
  return { placed, unplaced, totalQuotes, eligible: scored.length };
}
