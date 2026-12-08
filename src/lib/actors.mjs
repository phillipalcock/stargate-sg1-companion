// Actor name annotation: the first time a character is named in each plot
// part, the performer's name is added in brackets, e.g.
// "Jack O'Neill (Richard Dean Anderson)". Data comes only from the
// episode's own cast data (guest cast export), the library character
// entries (which carry the series performer), and, for the film page,
// the film's cast list. A character with no performer in the data gets
// no bracket. Nothing is guessed.

const RANK = /^(Dr|Doctor|Colonel|Col|Major|Maj|Captain|Capt|General|Gen|Lieutenant|Lt|Sergeant|Sgt|Senator|Master|Agent|Professor|Mr|Mrs|Ms)\.?\s+/i;

export function buildActorForms({ guestCast = [], libraryCharacters = [], extraCast = [], priorityNames = [] } = {}) {
  const byFull = new Map(); // full character name -> actor
  const add = (character, actor) => {
    if (!character || !actor) return;
    const full = String(character).replace(RANK, '').trim();
    if (full && !byFull.has(full)) byFull.set(full, String(actor).trim());
  };
  for (const g of guestCast) add(g.character, g.actor);
  for (const c of libraryCharacters) add(c.name, c.actor);
  for (const c of extraCast) add(c.character, c.actor);

  const forms = [];
  const usedSurface = new Set();
  const priority = new Set(priorityNames.map((n) => String(n).replace(RANK, '').trim()));
  for (const [full, actor] of byFull) {
    const parts = full.split(/\s+/);
    const surfaces = [full];
    if (parts.length > 1) {
      surfaces.push(parts[parts.length - 1]); // surname
      if (priority.has(full)) surfaces.push(parts[0]); // first name, main characters only
    }
    for (const surface of surfaces) {
      if (surface.length < 3) continue;
      const key = surface.toLowerCase();
      if (usedSurface.has(key)) continue;
      usedSurface.add(key);
      forms.push({ surface, full, actor });
    }
  }
  forms.sort((a, b) => b.surface.length - a.surface.length);
  return { byFull, forms };
}

function escapeHtml(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeRegExp(t) {
  return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Annotate plain or markdown text. Returns text with " (Actor)" inserted
// after the first mention of each character not yet in `seen` (a Set of
// full names the caller resets per part). In markdown text a mention may
// be wrapped in ** markers; the bracket goes after the closing markers.
export function annotateActors(text, forms, seen) {
  let out = String(text);
  // Group surfaces by character; annotate at the longest surface form
  // that occurs (full name beats surname beats first name).
  const byChar = new Map();
  for (const f of forms) {
    if (!byChar.has(f.full)) byChar.set(f.full, []);
    byChar.get(f.full).push(f);
  }
  for (const [full, charForms] of byChar) {
    if (seen.has(full)) continue;
    let best = null;
    for (const f of charForms) {
      const re = new RegExp(`\\b${escapeRegExp(f.surface)}(\\*\\*)?('s|\u2019s)?`);
      const m = re.exec(out);
      if (m && (!best || f.surface.length > best.f.surface.length)) {
        best = { f, index: m.index, length: m[0].length };
      }
    }
    if (best) {
      const insertAt = best.index + best.length;
      out = out.slice(0, insertAt) + ` (${best.f.actor})` + out.slice(insertAt);
      seen.add(full);
    }
  }
  return out;
}

// For plain text that will be rendered as HTML: escape first, then
// annotate (actor names contain no HTML-significant characters beyond
// apostrophes, which are safe in text content).
export function annotateActorsHtml(text, forms, seen) {
  return annotateActors(escapeHtml(text), forms, seen);
}

// Display helper for callout speakers: "Apophis" -> "Apophis (Peter Williams)".
export function speakerWithActor(speaker, byFull) {
  if (!speaker) return speaker;
  const full = String(speaker).replace(RANK, '').trim();
  const actor = byFull.get(full) || byFull.get(String(speaker).trim());
  return actor ? `${speaker} (${actor})` : speaker;
}

// Annotate a group of texts that form one part (or one chunk): for each
// character, the actor bracket goes on the first occurrence of the
// fullest form of their name used anywhere in the group, so a part that
// opens with "Jack's" but later names "Jack O'Neill" annotates the full
// name. Returns the annotated texts in order.
export function annotateActorsGroup(texts, forms) {
  const joined = texts.join('\n');
  const byChar = new Map();
  for (const f of forms) {
    if (!byChar.has(f.full)) byChar.set(f.full, []);
    byChar.get(f.full).push(f);
  }
  const chosen = new Map(); // full -> surface to annotate
  for (const [full, charForms] of byChar) {
    const sorted = [...charForms].sort((a, b) => b.surface.length - a.surface.length);
    for (const f of sorted) {
      const re = new RegExp(`\\b${escapeRegExp(f.surface)}(\\*\\*)?('s|\u2019s)?`);
      if (re.test(joined)) { chosen.set(full, f); break; }
    }
  }
  const seen = new Set();
  return texts.map((text) => {
    let out = String(text);
    for (const [full, f] of chosen) {
      if (seen.has(full)) continue;
      // Prefer a plain mention; fall back to a possessive one.
      const plain = new RegExp(`\\b${escapeRegExp(f.surface)}(\\*\\*)?(?!['\u2019]s)`);
      const poss = new RegExp(`\\b${escapeRegExp(f.surface)}(\\*\\*)?('s|\u2019s)?`);
      const m = plain.exec(out) || poss.exec(out);
      if (m) {
        const insertAt = m.index + m[0].length;
        out = out.slice(0, insertAt) + ` (${f.actor})` + out.slice(insertAt);
        seen.add(full);
      }
    }
    return out;
  });
}
