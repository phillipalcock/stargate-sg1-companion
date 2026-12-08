// Backstory inserts: short blocks placed immediately BEFORE a beat
// that depends on earlier material (the film, an earlier episode, or
// an earlier beat of this episode), so a first time viewer is never
// lost at the moment it matters. Two sources:
//  - manual inserts, hand written in the episode's moments file
//    (kind: 'backstory'), which always win;
//  - generated inserts: the first paragraph in the episode that names
//    a library element whose first appearance is an earlier episode
//    (or the film) gets a one or two sentence insert built from that
//    element's library description. Capped, and skipped when the
//    episode's own text has already introduced the element earlier.
// Backstory only ever reaches backwards, so it cannot spoil.

function firstSentences(text, maxWords = 38) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  let out = '';
  for (const s of sentences) {
    const next = out ? out + ' ' + s : s;
    if (next.split(/\s+/).length > maxWords && out) break;
    out = next;
    if (out.split(/\s+/).length >= 18) break;
  }
  return out;
}

// elements: [{ name, firstEpisode (code string or 'MOVIE' or null),
//              description }]
// currentCode: this episode's code; order: array of codes in series
// order (plus 'MOVIE' first) used to test "earlier".
export function buildBackstoryInserts(input) {
  const paras = input.plotParagraphs || [];
  const order = input.order || [];
  const myIdx = order.indexOf(input.currentCode);
  const inserts = [];
  const manualParas = new Set((input.manual || []).map((m) => m.para));
  for (const m of input.manual || []) {
    inserts.push({ para: m.para, name: m.title || null, text: m.text, manual: true });
  }
  if (myIdx > 0) {
    for (const el of input.elements || []) {
      if (inserts.length >= 3) break;
      if (!el.firstEpisode || el.firstEpisode === input.currentCode) continue;
      const firstIdx = order.indexOf(el.firstEpisode);
      if (firstIdx === -1 || firstIdx >= myIdx) continue;
      const desc = firstSentences(el.description);
      if (!desc) continue;
      // First paragraph naming the element.
      const nameRe = new RegExp(`\\b${el.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      const pi = paras.findIndex((p) => nameRe.test(p));
      if (pi === -1 || manualParas.has(pi)) continue;
      inserts.push({
        para: pi,
        name: el.name,
        text: `${el.name}: ${desc}`,
        manual: false,
      });
    }
  }
  return inserts.sort((a, b) => a.para - b.para);
}
