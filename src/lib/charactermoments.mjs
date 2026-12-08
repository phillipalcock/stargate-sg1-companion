// Character moments collected from the episode moments data.
//
// The episode pages are the source: each episode's moments file
// (src/data/moments/<CODE>.json) may carry moments of kind "character"
// (trait note in `note`) or "both" (a major line plus a trait note in
// `characterNote`). This module collects those records per character so
// the library character pages can present the same records as a
// collection view. Nothing is derived or rewritten here: the note text
// is carried verbatim, and the time and basis are the episode's own.
//
// Input shape mirrors import.meta.glob output: an array of parsed
// moments files, each { code, moments: [...] }.

// Returns a Map: speaker name -> array of
// { code, para, time, timeBasis, note } sorted by episode code, then time.
export function collectCharacterMoments(momentsFiles) {
  const byCharacter = new Map();
  for (const file of momentsFiles || []) {
    if (!file || !file.code || !Array.isArray(file.moments)) continue;
    for (const m of file.moments) {
      if (m.kind !== 'character' && m.kind !== 'both') continue;
      if (!m.speaker) continue;
      const note = m.kind === 'both' ? m.characterNote : m.note;
      if (!note) continue;
      const rec = {
        code: file.code,
        para: typeof m.para === 'number' ? m.para : null,
        time: typeof m.time === 'number' ? m.time : null,
        timeBasis: m.timeBasis || null,
        note,
      };
      if (!byCharacter.has(m.speaker)) byCharacter.set(m.speaker, []);
      byCharacter.get(m.speaker).push(rec);
    }
  }
  for (const list of byCharacter.values()) {
    list.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : (a.time || 0) - (b.time || 0)));
  }
  return byCharacter;
}
