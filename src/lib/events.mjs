// Major events in gold: turning points derived by rule from the repo's
// own data only (library first/last appearance records, library episode
// counts, story arc records, episode position, and the Fate statements
// on library character pages). Nothing is invented and no significance
// is asserted beyond what those records state. The rules, stated so the
// selection is auditable (also written into TRACKER.md):
//
//   E1 First appearance: a linked library entry whose firstEpisode is
//      this episode and which appears in 5 or more episodes across the
//      series. Below that, a debut is a one-off, not a series turning
//      point.
//   E2 Final appearance: a linked entry whose lastEpisode is this
//      episode, same threshold. Suppressed on the series finale
//      (S10E20), where one structural event stands instead, and
//      suppressed for a character who dies in this episode (E3 wins).
//   E3 Death: a character whose library page Fate statement says they
//      died in an episode it names (title matched inside the season the
//      statement gives), and who is linked to that episode. Parsed by
//      parseDeaths below from the library pages themselves.
//   E4 Arc milestone: an arc linked to this episode whose library
//      record starts (firstEpisode) or ends (lastEpisode) here.
//   E5 Structural: the season finale (last numbered episode of a
//      season), and the series finale on S10E20.
//
// Placement: first appearances sit at the first plot paragraph that
// names the entry; final appearances and deaths at the last paragraph
// that names them (deaths prefer a paragraph that also carries a death
// word); arc openings at the first paragraph, arc closings and finales
// at the last. Fallbacks are the first or last paragraph respectively.
// A major event note states what changed in THIS episode only; it never
// describes future outcomes.

const MAJOR_MIN = 5;

function escRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Candidate name surfaces for matching an entry name in plot prose:
// the full name, the part before a bracket, the bracketed short form,
// the surname and the first name.
export function nameSurfaces(name) {
  const full = String(name || '').trim();
  if (!full) return [];
  const out = new Set([full]);
  const pre = full.replace(/\s*\(.*?\)\s*/g, '').trim();
  if (pre) out.add(pre);
  const paren = /\((.*?)\)/.exec(full);
  if (paren && paren[1].length >= 3) out.add(paren[1]);
  const parts = pre.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    out.add(parts[parts.length - 1]);
    if (parts[0].length >= 4) out.add(parts[0]);
  }
  return [...out].filter((s) => s.length >= 3);
}

function paraMentions(para, surfaces) {
  const text = String(para || '');
  return surfaces.some((s) => new RegExp(`\\b${escRe(s)}\\b`, 'i').test(text));
}

const DEATH_WORD = /\b(dies|died|dead|death|killed|kills|shot|fatal)\b/i;

// input: {
//   code, season, number, seasonTotal,
//   plotParagraphs: string[],
//   entries: [{ name, category, firstEpisode, lastEpisode, count }],
//   arcs: [{ name, firstEpisode, lastEpisode }],
//   deaths: [{ name, code }],   // series-wide, from parseDeaths
//   linkedNames: string[],      // every name linked to this episode
// }
export function deriveMajorEvents(input) {
  const paras = input.plotParagraphs || [];
  if (paras.length === 0) return [];
  const last = paras.length - 1;
  const events = [];
  const deathHere = new Set(
    (input.deaths || []).filter((d) => d.code === input.code).map((d) => d.name)
  );
  const linked = new Set(input.linkedNames || []);

  const firstMention = (name) => {
    const surfaces = nameSurfaces(name);
    for (let i = 0; i < paras.length; i++) if (paraMentions(paras[i], surfaces)) return i;
    return -1;
  };
  const lastMention = (name) => {
    const surfaces = nameSurfaces(name);
    for (let i = last; i >= 0; i--) if (paraMentions(paras[i], surfaces)) return i;
    return -1;
  };

  // E3 deaths first, so E2 can defer to them.
  for (const name of deathHere) {
    if (!linked.has(name)) continue;
    const surfaces = nameSurfaces(name);
    let para = -1;
    for (let i = last; i >= 0; i--) {
      if (paraMentions(paras[i], surfaces) && DEATH_WORD.test(paras[i])) { para = i; break; }
    }
    if (para < 0) para = lastMention(name);
    if (para < 0) para = last;
    events.push({
      para, kind: 'death', name,
      note: `${name} dies in this episode.`,
      source: `The ${name} library page, Fate statement`,
    });
  }

  for (const e of input.entries || []) {
    if (!e || !e.name) continue;
    if ((e.count || 0) < MAJOR_MIN) continue;
    if (e.firstEpisode === input.code) {
      const p = firstMention(e.name);
      events.push({
        para: p >= 0 ? p : 0, kind: 'first', name: e.name,
        note: `First appearance: ${e.name}.`,
        source: `The ${e.name} library record (first episode ${e.firstEpisode}, ${e.count} episodes)`,
      });
    }
    if (e.lastEpisode === input.code && input.code !== 'S10E20' && !deathHere.has(e.name)) {
      const p = lastMention(e.name);
      events.push({
        para: p >= 0 ? p : last, kind: 'last', name: e.name,
        note: `Final appearance: ${e.name} (${e.count} episodes across the series).`,
        source: `The ${e.name} library record (last episode ${e.lastEpisode}, ${e.count} episodes)`,
      });
    }
  }

  for (const a of input.arcs || []) {
    if (!a || !a.name) continue;
    const arcLabel = /^The\s/i.test(a.name) ? a.name : `The ${a.name}`;
    if (a.firstEpisode === input.code) {
      events.push({
        para: 0, kind: 'arc-open', name: a.name,
        note: `${arcLabel} story arc opens in this episode.`,
        source: `The ${a.name} library record (first episode ${a.firstEpisode})`,
      });
    }
    if (a.lastEpisode === input.code) {
      events.push({
        para: last, kind: 'arc-close', name: a.name,
        note: `${arcLabel} story arc closes in this episode.`,
        source: `The ${a.name} library record (last episode ${a.lastEpisode})`,
      });
    }
  }

  if (input.code === 'S10E20') {
    events.push({
      para: last, kind: 'finale', name: 'Unending',
      note: 'The series finale: the last episode of SG-1.',
      source: 'Episode position in the series data (Season 10, final episode)',
    });
  } else if (input.season >= 1 && input.number > 0 && input.number === input.seasonTotal) {
    events.push({
      para: last, kind: 'finale', name: `Season ${input.season} finale`,
      note: `The Season ${input.season} finale.`,
      source: 'Episode position in the series data',
    });
  }

  events.sort((a, b) => a.para - b.para || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  return events;
}

// Parse character deaths out of the library pages' Fate statements.
// libraryEntries: [{ name, category, body }] (body = markdown after the
// frontmatter). episodeIndex: [{ code, season, title }].
// A death is recorded only when ALL of these hold:
//   - the entry is a character and its page has a "Fate:" paragraph;
//   - the Fate text uses a death verb (died, was killed, is killed) and
//     does not say the death happened "before the events of" an episode
//     (an off-screen death reported later is not a death in an episode);
//   - the Fate text names an episode title, matched among the episodes
//     of the season the statement itself gives ("died in Season 7, in
//     Heroes Part 2"), longest title winning;
//   - the matched episode is in the character's own Episodes list on
//     the same library page.
// Returns [{ name, code, source }] where source is the Fate sentence.
export function parseDeaths(libraryEntries, episodeIndex) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const bySeason = new Map();
  for (const e of episodeIndex || []) {
    if (!bySeason.has(e.season)) bySeason.set(e.season, []);
    bySeason.get(e.season).push({ code: e.code, title: norm(e.title) });
  }
  const out = [];
  for (const entry of libraryEntries || []) {
    if (!entry || entry.category !== 'character') continue;
    const body = String(entry.body || '');
    const fateLine = (body.match(/^Fate:\s*(.*)$/m) || [])[1];
    if (!fateLine) continue;
    if (!/\b(died|was killed|is killed|were killed)\b/i.test(fateLine)) continue;
    if (/\bdied before\b/i.test(fateLine)) continue;
    const seasonMatch = /Season\s+(\d+)/i.exec(fateLine);
    if (!seasonMatch) continue;
    const candidates = bySeason.get(Number(seasonMatch[1])) || [];
    const fateNorm = ` ${norm(fateLine)} `;
    let best = null;
    for (const c of candidates) {
      if (!c.title) continue;
      if (fateNorm.includes(` ${c.title} `) || fateNorm.includes(` ${c.title},`)) {
        if (!best || c.title.length > best.title.length) best = c;
      }
    }
    if (!best) continue;
    const listMatch = /## Episodes\s*\n+([^\n#]+)/.exec(body);
    const codes = listMatch ? listMatch[1].split(',').map((x) => x.trim()) : [];
    if (!codes.includes(best.code)) continue;
    const sentence = fateLine.split(/(?<=[.!?])\s+/)[0];
    out.push({ name: entry.name, code: best.code, source: sentence });
  }
  return out;
}
