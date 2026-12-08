// The Crisis: one identified crisis point per episode, the beat where
// the episode's major problem lands. Derivation is rule based from the
// plot text: sentences are scored on crisis signals (attacks, captures,
// deadlines, betrayals, failures), with a position weighting toward the
// middle acts where crises land. The statement is the winning sentence
// itself, trimmed, so it states the problem and nothing after it. If no
// sentence scores at the threshold, the episode is honestly recorded
// as having no derivable crisis beat rather than forcing one.

const SIGNALS = [
  [/\battack(s|ed|ing)?\b/i, 3],
  [/\bcaptur(e|es|ed|ing)\b/i, 3],
  [/\bkidnap/i, 3],
  [/ambush/i, 3],
  [/\bhostage/i, 3],
  [/\btrapped\b/i, 3],
  [/\bsurrounded\b/i, 3],
  [/\boverrun\b/i, 3],
  [/\bbetray(s|ed|al)?\b/i, 3],
  [/\bcountdown\b/i, 3],
  [/\bdeadline\b/i, 2],
  [/\binfect(ed|ion)?\b/i, 3],
  [/\bdying\b/i, 3],
  [/\bdies\b/i, 2],
  [/\bkilled\b/i, 2],
  [/\bdestroy(s|ed)?\b/i, 2],
  [/\bfail(s|ed|ing|ure)?\b/i, 2],
  [/\bsurrender(s|ed)?\b/i, 2],
  [/\bemerges? (through|from)\b/i, 1],
  [/\bfiring\b/i, 2],
  [/\bopens fire\b/i, 3],
  [/\bexplod|explosion\b/i, 2],
  [/\bcollaps/i, 2],
  [/\bseized\b/i, 2],
  [/\btaken (prisoner|captive)\b/i, 3],
  [/\bno way (out|back)\b/i, 2],
  [/\bwill die\b/i, 3],
  [/\bmust (stop|prevent|destroy)\b/i, 1],
  [/under fire/i, 3],
  [/\bwounded\b/i, 2],
  [/\bshot (dead|down)\b/i, 3],
  [/\bsentenced\b/i, 2],
  [/\bcondemned\b/i, 2],
  [/\bplague\b/i, 3],
  [/\boutbreak\b/i, 2],
  [/\bmalfunction/i, 2],
  [/\bradiation\b/i, 2],
  [/\bpoison/i, 2],
  [/losing (power|air|oxygen)/i, 3],
  [/\bno choice\b/i, 1],
  [/\bbomb\b/i, 3],
  [/\bkills?\b/i, 3],
];

function splitSentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z"“])/)
    .map((x) => x.trim())
    .filter((x) => x.length > 12);
}

function trimWords(sentence, maxWords = 40) {
  const words = sentence.split(/\s+/);
  if (words.length <= maxWords) return sentence;
  return words.slice(0, maxWords).join(' ') + '...';
}

export function pickCrisis(input) {
  const paras = input.plotParagraphs || [];
  let best = null;
  paras.forEach((p, pi) => {
    for (const s of splitSentences(p)) {
      let score = 0;
      for (const [re, w] of SIGNALS) if (re.test(s)) score += w;
      if (score === 0) continue;
      const frac = paras.length > 1 ? pi / (paras.length - 1) : 0.5;
      // Crises land in the middle acts: full weight between 30% and
      // 80% through the plot, tapering outside that band.
      const posBonus = frac >= 0.3 && frac <= 0.8 ? 2 : frac >= 0.15 && frac < 0.3 ? 1 : 0;
      const total = score + posBonus;
      if (!best || total > best.total) best = { para: pi, sentence: s, total, score };
    }
  });
  if (!best || !(best.score >= 3 || (best.score >= 2 && best.total >= 4))) return null;
  let statement = trimWords(best.sentence);
  if (/^.{0,30}\]\]/.test(statement)) statement = statement.replace(/^.*?\]\]\s*/, '');
  statement = statement
    .replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, '$1')
    .replace(/\]\]/g, '');
  return { para: best.para, statement, derived: true };
}
