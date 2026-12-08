// Actor name annotation: the first time a character is named in each plot
// part, the performer's name is added in brackets, e.g.
// "Jack O'Neill (Richard Dean Anderson)". Data comes only from the
// episode's own cast data (guest cast export), the library character
// entries (which carry the series performer), and, for the film page,
// the film's cast list. A character with no performer in the data gets
// no bracket. Nothing is guessed.
//
// Safety rules (all three were live defects once, caught in the
// 2026-12-08 verification sweep):
//  - A surface must end at a word boundary: "Jack" never matches inside
//    "Jackson", "Adria" never matches inside "Adrian", "Serpent Guard"
//    never matches inside "Serpent Guards".
//  - A surname shared by two characters (Carter: Samantha and Jacob)
//    annotates only when exactly one of them is in this episode's cast;
//    otherwise the surname alone is left unannotated rather than
//    risking the wrong actor.
//  - Cast strings with descriptors ("Anubis, captain of Ra's guard")
//    register under the name before the comma only.

const RANK = /^(Dr|Doctor|Colonel|Col|Major|Maj|Captain|Capt|General|Gen|Lieutenant|Lt|Sergeant|Sgt|Senator|Master|Agent|Professor|Mr|Mrs|Ms)\.?\s+/i;

function cleanName(character) {
  return String(character || '').split(',')[0].replace(RANK, '').trim();
}

export function buildActorForms({ guestCast = [], libraryCharacters = [], extraCast = [], priorityNames = [] } = {}) {
  const byFull = new Map(); // full character name -> actor
  const present = new Set(); // characters in THIS episode's own cast lists
  const add = (character, actor, isPresent) => {
    if (!character || !actor) return;
    const full = cleanName(character);
    if (!full) return;
    if (!byFull.has(full)) byFull.set(full, String(actor).trim());
    if (isPresent) present.add(full);
  };
  for (const g of guestCast) add(g.character, g.actor, true);
  for (const c of extraCast) add(c.character, c.actor, true);
  for (const c of libraryCharacters) add(c.name, c.actor, false);
  for (const n of priorityNames) {
    const full = cleanName(n);
    if (full && byFull.has(full)) present.add(full);
  }

  // Collect candidate surfaces per character.
  const perChar = new Map(); // full -> [{surface, actor}]
  for (const [full, actor] of byFull) {
    const parts = full.split(/\s+/);
    const surfaces = [full];
    if (parts.length > 1) {
      surfaces.push(parts[parts.length - 1]); // surname
      if (present.has(full)) surfaces.push(parts[0]); // first name, episode cast only
    }
    perChar.set(full, surfaces.filter((s) => s.length >= 3).map((surface) => ({ surface, full, actor })));
  }
  // Resolve collisions: a surface claimed by more than one character is
  // kept only for a claimant who is present in this episode, and only
  // when exactly one claimant is present.
  const claims = new Map(); // lower surface -> Set of fulls
  for (const [full, list] of perChar) {
    for (const f of list) {
      const key = f.surface.toLowerCase();
      if (!claims.has(key)) claims.set(key, new Set());
      claims.get(key).add(full);
    }
  }
  const forms = [];
  for (const [full, list] of perChar) {
    for (const f of list) {
      const claimants = claims.get(f.surface.toLowerCase());
      if (claimants.size > 1) {
        const presentClaimants = [...claimants].filter((c) => present.has(c));
        if (!(presentClaimants.length === 1 && presentClaimants[0] === full)) continue;
      }
      forms.push(f);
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

// Plain mention: the surface ends at a true word boundary (not inside
// a longer word, not a possessive). Possessive mention: surface + 's.
function plainRe(surface) {
  return new RegExp(`\\b${escapeRegExp(surface)}(\\*\\*)?(?![A-Za-z'\\u2019])`);
}
function possRe(surface) {
  return new RegExp(`\\b${escapeRegExp(surface)}(\\*\\*)?('s|\\u2019s)(?![A-Za-z])`);
}
function anyRe(surface) {
  return new RegExp(`\\b${escapeRegExp(surface)}(\\*\\*)?('s|\\u2019s)?(?![A-Za-z])`);
}

// Find the first match of re in text that does not overlap a used span.
function findFree(re, text, spans) {
  const g = new RegExp(re.source, 'g');
  let m;
  while ((m = g.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (!spans.some(([a, b]) => start < b && end > a)) return { index: start, length: m[0].length };
    if (m[0].length === 0) g.lastIndex++;
  }
  return null;
}

// Annotate plain or markdown text. Returns text with " (Actor)" inserted
// after the first mention of each character not yet in `seen` (a Set of
// full names the caller resets per part).
export function annotateActors(text, forms, seen) {
  let out = String(text);
  const byChar = new Map();
  for (const f of forms) {
    if (!byChar.has(f.full)) byChar.set(f.full, []);
    byChar.get(f.full).push(f);
  }
  const spans = [];
  for (const [full, charForms] of byChar) {
    if (seen.has(full)) continue;
    let best = null;
    for (const f of charForms) {
      const m = findFree(plainRe(f.surface), out, spans) || findFree(possRe(f.surface), out, spans);
      if (m && (!best || f.surface.length > best.f.surface.length)) best = { f, ...m };
    }
    if (best) {
      const insertAt = best.index + best.length;
      out = out.slice(0, insertAt) + ` (${best.f.actor})` + out.slice(insertAt);
      spans.push([best.index, insertAt + best.f.actor.length + 3]);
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
  const full = cleanName(speaker);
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
      if (anyRe(f.surface).test(joined)) { chosen.set(full, f); break; }
    }
  }
  const seen = new Set();
  return texts.map((text) => {
    let out = String(text);
    const spans = [];
    for (const [full, f] of chosen) {
      if (seen.has(full)) continue;
      const m = findFree(plainRe(f.surface), out, spans) || findFree(possRe(f.surface), out, spans);
      if (m) {
        const insertAt = m.index + m.length;
        out = out.slice(0, insertAt) + ` (${f.actor})` + out.slice(insertAt);
        spans.push([m.index, insertAt + f.actor.length + 3]);
        seen.add(full);
      }
    }
    return out;
  });
}
