// Sidelines: the series theme tracker. Tags are derived from the
// episode's own plot sentences (rule based, conservative) plus any
// hand-flagged sideline beats in the episode's moments file. Every tag
// carries the plot sentence that earned it as its note, so a tag never
// claims more than the episode's own text shows. Spoiler discipline:
// notes quote or paraphrase only this episode's own plot.

const RULES = {
  'gender-military': [
    /reproductive organs/i,
    /\bwoman officer\b/i,
    /\bfemale officer\b/i,
    /because (she|I) (am|is) a woman/i,
    /being a woman/i,
    /\bgender\b/i,
  ],
  'science-vs-military': [
    /another scientist/i,
    /theoretical astrophysicist/i,
    /\bdisobey(s|ed)? (the |his |her |their )?orders\b/i,
    /\bagainst (direct |his |her |their )?orders\b/i,
    /(Daniel|Carter|Sam|Jackson) (argues|objects|protests|refuses|insists|disagrees)/,
  ],
  'false-gods': [
    /false god/i,
    /pos(es|ing) as (a |the )?god/i,
    /pretend(s|ing)? to be (a )?god/i,
    /believes? (he|she|it) is a god/i,
    /worship(s|ped)? (him|her|them) as/i,
    /as their god/i,
    /demands? worship/i,
  ],
  power: [
    /hunger for power/i,
    /absolute power/i,
    /power corrupts/i,
    /\benslave/i,
    /rule (over|the galaxy|the world)/i,
    /seeks? (ultimate )?power/i,
    /\bdominate (the|all)/i,
  ],
  'secrecy-ethics': [
    /cover story/i,
    /cover-up/i,
    /\bclassified\b/i,
    /keep (it|the program|this) secret/i,
    /never (know|learn) (the truth|of)/i,
    /reveal the (existence|program|Stargate)/i,
    /the public (must|can) never/i,
  ],
  'family-loss': [
    /(his|her|their) (wife|husband|son|daughter|child|children) (was|were|is|had been) (dead|killed|taken|lost)/i,
    /(wife|husband|son|daughter) (died|was killed|was taken)/i,
    /\bgrief\b/i,
    /\bmourning\b/i,
    /lost (his|her|their) (son|daughter|wife|husband|child)/i,
    /death of (his|her|their) (son|daughter|wife|husband|child)/i,
    /(son|daughter|wife|husband)'s death/i,
    /still grieving/i,
    /anniversary of [^.]{0,40}death/i,
  ],
  'humanity-machines': [
    /Replicator/,
    /\bandroid\b/i,
    /artificial (life|intelligence|being)/i,
    /human-form Replicator/i,
    /\brobotic\b/i,
  ],
  'diplomacy-vs-force': [
    /\bnegotiat/i,
    /\bdiplomat/i,
    /\btreaty\b/i,
    /peace talks/i,
    /\balliance\b/i,
    /\bambassador\b/i,
    /\btruce\b/i,
  ],
};

function splitSentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z"“])/)
    .map((x) => x.trim())
    .filter((x) => x.length > 12);
}

function trimNote(sentence, maxWords = 42) {
  const words = sentence.split(/\s+/);
  if (words.length <= maxWords) return sentence;
  return words.slice(0, maxWords).join(' ') + '...';
}

// input: { plotParagraphs: string[], manualTags?: [{id, note, para}] }
// Returns up to 4 tags: [{ id, note, para }] in sideline definition
// order, manual tags first in priority.
export function tagEpisode(input, definitions) {
  const paras = input.plotParagraphs || [];
  const found = new Map();
  for (const mt of input.manualTags || []) {
    if (mt && mt.id && !found.has(mt.id)) {
      found.set(mt.id, { id: mt.id, note: mt.note, para: typeof mt.para === 'number' ? mt.para : null, manual: true });
    }
  }
  const sentences = [];
  paras.forEach((p, pi) => {
    for (const s of splitSentences(p)) sentences.push({ s, pi });
  });
  for (const def of definitions) {
    if (found.has(def.id)) continue;
    const rules = RULES[def.id] || [];
    for (const { s, pi } of sentences) {
      if (rules.some((re) => re.test(s))) {
        found.set(def.id, { id: def.id, note: trimNote(s), para: pi, manual: false });
        break;
      }
    }
  }
  // Data signals: a Replicator episode always works the machines
  // sideline, even when the plot prose avoids the trigger words.
  if (!found.has('humanity-machines') && (input.races || []).some((r) => /Replicator/i.test(r))) {
    const hit = sentences.find(({ s }) => /Replicator/.test(s))
      || splitSentences(input.summary || '').map((s) => ({ s, pi: null })).find(({ s }) => /Replicator/.test(s));
    if (hit) found.set('humanity-machines', { id: 'humanity-machines', note: trimNote(hit.s), para: hit.pi, manual: false });
  }
  const order = new Map(definitions.map((d, i) => [d.id, i]));
  return [...found.values()]
    .sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99))
    .slice(0, 4);
}
