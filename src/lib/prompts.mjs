// AI recreation prompt builder for The Stargate SG-1 Companion.
//
// Builds copy-ready prompts for every episode from repo data only:
// the export JSON (summaries, plots, library descriptions), the episode
// frontmatter (characters, planets, races, technology, arcs, concepts)
// and the study questions. Nothing is invented: where the library only
// holds a stub for a planet, the prompt falls back to the episode's own
// summary; where an episode never leaves Earth, the map covers the
// episode's Earth locations instead of a fictional world.
//
// Used by: src/components/EpisodeView.astro (web section),
// scripts/generate-downloads.mjs (study sheets) and
// scripts/validate.mjs (build-time coverage check).

// Names used in episode frontmatter that belong to a merged canonical entry.
export const NAME_ALIASES = {
  'Dr. Daniel Jackson': 'daniel-jackson',
  'Lt. Colonel Cameron Mitchell': 'cameron-mitchell',
  'Lt. Gen. George Hammond': 'george-hammond',
  'Major General Hank Landry': 'hank-landry',
  "Hak'tyl III": 'haktyl',
  "Hak'tyl ll": 'haktyl',
};

const STUB_PATTERNS = [
  /^Played by /,
  /Add your own notes/,
  /Reference entry created/,
  /a stub to/i,
];

/** True when a library description is only a placeholder stub. */
export function isStubDescription(d) {
  if (!d || !String(d).trim()) return true;
  const t = String(d).trim();
  return STUB_PATTERNS.some((re) => re.test(t));
}

/** Sanitise source text for use inside a prompt: single line, plain
 *  punctuation, and never an em dash in visible output. */
export function cleanPromptText(s) {
  return String(s || '')
    .replace(/\[\[|\]\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s+-\s+/g, ', ')
    .trim();
}

export function splitSentences(text) {
  const t = cleanPromptText(text);
  if (!t) return [];
  const raw = (t.match(/[^.!?]+[.!?]+["”’']?/g) || [t]).map((x) => x.trim()).filter(Boolean);
  // Merge tiny fragments (for example "Dr.") into the following sentence so
  // beats never end mid-name.
  const out = [];
  let carry = '';
  for (const s of raw) {
    const merged = carry ? `${carry} ${s}` : s;
    if (s.length < 15 && s !== raw[raw.length - 1]) { carry = merged; continue; }
    out.push(merged);
    carry = '';
  }
  if (carry) {
    if (out.length) out[out.length - 1] = `${out[out.length - 1]} ${carry}`;
    else out.push(carry);
  }
  return out;
}

/** firstSentences without its trailing full stop, for embedding mid-sentence. */
export function sentenceCore(text, maxChars = 420) {
  return firstSentences(text, maxChars).replace(/[.!?]+$/, '');
}

/** First sentences of a text, capped at maxChars (cut at a sentence end). */
export function firstSentences(text, maxChars = 420) {
  const out = [];
  let len = 0;
  for (const s of splitSentences(text)) {
    if (out.length > 0 && len + s.length > maxChars) break;
    out.push(s);
    len += s.length + 1;
    if (len >= maxChars) break;
  }
  return out.join(' ');
}

const TERMINAL = /[.!?"”’…)]\s*$/;
/** Plot paragraphs with a truncated final sentence dropped, mirroring
 *  cleanPlot in companion.ts so prompts never quote a half sentence. */
export function cleanPlotParagraphs(plot) {
  const raw = String(plot || '');
  let paras = raw.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const truncated = raw.trim().length > 0 && !TERMINAL.test(raw.trim());
  if (truncated && paras.length > 0) {
    let last = paras[paras.length - 1];
    const cut = Math.max(
      last.lastIndexOf('. '), last.lastIndexOf('! '), last.lastIndexOf('? '),
      last.lastIndexOf('."'), last.lastIndexOf('?"'), last.lastIndexOf('!"')
    );
    if (cut > 0) paras[paras.length - 1] = last.slice(0, cut + 1);
    else paras = paras.slice(0, -1);
  }
  return paras;
}

const HOSTILE_FACTIONS = new Set(['System Lords', 'Ori', 'NID', 'Earth Politics']);
const ALIEN_STUDY_RACES = ['Goa\'uld', 'Ori', 'Replicators', 'Asgard', 'Nox', 'Reetou', 'Ancients', 'Tok\'ra', 'Tollan', 'Furlings'];

function realDesc(entry) {
  if (!entry || isStubDescription(entry.description)) return null;
  return cleanPromptText(entry.description);
}

/**
 * input: {
 *   code, title, summary, plotParagraphs: string[],
 *   planets: [{ name, description, detail, gateAddress }],
 *   characters: [{ name, description, faction, episodeCount }],
 *   races: [{ name, description }],
 *   technology: string[], arcs: string[], concepts: string[],
 *   questions: string[], focusName: string | null,
 *   context: 'site' | 'sheet'
 * }
 */
export function buildAiPrompts(input) {
  const code = input.code;
  const title = cleanPromptText(input.title);
  const summary = cleanPromptText(input.summary || '');
  const paras = (input.plotParagraphs || []).map(cleanPromptText).filter(Boolean);
  const story = firstSentences(summary || paras[0] || '', 430);

  const planets = input.planets || [];
  const mainPlanet = planets.find((p) => p.name !== 'Earth') || planets[0] || null;
  const earthPlanet = planets.find((p) => p.name === 'Earth') || null;
  const offWorld = !!(mainPlanet && mainPlanet.name !== 'Earth');

  const planetDesc = mainPlanet ? realDesc(mainPlanet) : null;
  const earthDesc = earthPlanet ? realDesc(earthPlanet) : null;

  const settingLine = offWorld
    ? `Setting: ${mainPlanet.name}${planetDesc ? `, ${sentenceCore(planetDesc, 200)}` : ', the world SG-1 visits in this episode'}.`
    : `Setting: Stargate Command and the Earth locations of this episode${earthDesc ? `. ${sentenceCore(earthDesc, 200)}` : ''}.`;

  const settingShort = offWorld ? `on ${mainPlanet.name}` : 'at Stargate Command on Earth';

  // ---- 1. Scene prompt -------------------------------------------------
  const presentNames = (input.characters || []).map((c) => c.name).slice(0, 5);
  const tech = (input.technology || []).slice(0, 3);
  const scenePrompt = [
    `Cinematic film still from a science fiction television episode, widescreen 16:9.`,
    `Recreate the key scene of Stargate SG-1 ${code}, "${title}": ${story}`,
    settingLine,
    presentNames.length ? `In the scene: ${presentNames.join(', ')}, shown in their in-universe roles and clothing, with original faces created for these fictional characters.` : '',
    tech.length ? `Key technology in frame: ${tech.join(', ')}.` : '',
    `Lighting and mood: dramatic cinematic lighting, deep teal and blue tones with warm highlights, a sense of wonder and danger.`,
    `Composition: wide shot, the characters in the mid-ground, the environment richly detailed around them.`,
    `Photorealistic, sharp detail, no text, no captions, no watermark, and no likeness of any real actor.`,
  ].filter(Boolean).join(' ');

  // ---- 2. Character prompts -------------------------------------------
  const chars = (input.characters || []).filter((c) => c && c.name);
  const focus = chars.find((c) => c.name === input.focusName) || chars[0] || null;

  function characterPrompt(c) {
    const desc = realDesc(c);
    return [
      `Character study portrait, vertical 4:5, for Nano Banana Pro.`,
      `${c.name}, a fictional character from Stargate SG-1${desc ? `: ${sentenceCore(desc, 220)}` : ', a central figure in this episode'}.`,
      `Shown as they appear around the events of ${code}, "${title}", ${settingShort}.`,
      c.faction ? `Affiliation in the story: ${cleanPromptText(c.faction)}.` : '',
      `Three-quarter portrait: head, shoulders and costume in frame, an expression that fits their role in this story.`,
      `Costume and props consistent with their in-universe role.`,
      `An original face created for this fictional character; do not base it on any real actor.`,
      `Cinematic lighting, shallow depth of field, photorealistic detail in skin, hair and fabric, plain dark background, no text.`,
    ].filter(Boolean).join(' ');
  }

  const characterPrompts = [];
  if (focus) {
    characterPrompts.push({ name: focus.name, kind: 'character', label: `Character study: ${focus.name}`, prompt: characterPrompt(focus) });
  }
  // Antagonist: a named character from a hostile faction, most linked first.
  const antagonist = chars
    .filter((c) => focus && c.name !== focus.name && c.faction && HOSTILE_FACTIONS.has(c.faction))
    .sort((a, b) => (b.episodeCount || 0) - (a.episodeCount || 0))[0];
  if (antagonist) {
    characterPrompts.push({ name: antagonist.name, kind: 'character', label: `Character study: ${antagonist.name} (the antagonist)`, prompt: characterPrompt(antagonist) });
  } else {
    // Alien study fallback: a notable alien race from this episode, unless a
    // character already covers that faction.
    const race = (input.races || []).find((r) => {
      if (!r || !ALIEN_STUDY_RACES.includes(r.name)) return false;
      if (!realDesc(r)) return false;
      if (chars.some((c) => c.faction === r.name)) return false;
      if (focus && focus.name === r.name) return false;
      return true;
    });
    if (race) {
      characterPrompts.push({
        name: race.name,
        kind: 'alien',
        label: `Alien study: ${race.name}`,
        prompt: [
          `Alien species study, vertical 4:5, for Nano Banana Pro.`,
          `The ${race.name}, from Stargate SG-1: ${firstSentences(realDesc(race), 240)}`,
          `Shown as they appear around the events of ${code}, "${title}", ${settingShort}.`,
          `Full character design study: face, build, clothing and technology in frame.`,
          `Original designs for fictional beings; do not base any face on a real actor.`,
          `Cinematic lighting, photorealistic, highly detailed, plain dark background, no text.`,
        ].join(' '),
      });
    }
  }

  // ---- 3. Map prompt ----------------------------------------------------
  let map;
  if (offWorld) {
    const detail = mainPlanet && !isStubDescription(mainPlanet.detail) ? cleanPromptText(mainPlanet.detail) : null;
    const known = planetDesc || detail
      ? `Known from the Companion library: ${firstSentences(planetDesc || detail, 260)}`
      : `Base the terrain and the locations on the episode itself: ${firstSentences(summary || paras[0] || '', 220)}`;
    const gate = mainPlanet.gateAddress
      ? `Mark the Stargate with a ring symbol, and in the legend print its gate address exactly as these numbers: ${cleanPromptText(mainPlanet.gateAddress)}.`
      : `Mark the Stargate with a ring symbol and label it Stargate.`;
    map = {
      title: `Map of ${mainPlanet.name}`,
      prompt: [
        `Stylised illustrated map of ${mainPlanet.name}, the world from Stargate SG-1 ${code}, "${title}", for Nano Banana Pro.`,
        `This is an artistic recreation for study notes, not official cartography.`,
        known,
        `Show the Stargate as the central landmark, the places this episode visits, labelled regions and terrain, a compass rose and a small legend.`,
        gate,
        `Style: hand-drawn cartography mixed with a science fiction mission briefing, muted earth colours with teal and gold accents, clean readable labels, widescreen 16:9, no photographs, no people.`,
      ].join(' '),
    };
  } else {
    map = {
      title: 'Map of the episode locations (Earth)',
      prompt: [
        `Stylised illustrated map of the Earth locations from Stargate SG-1 ${code}, "${title}", for Nano Banana Pro.`,
        `This is an artistic recreation for study notes, not official cartography.`,
        `Centre the map on Stargate Command, the underground base beneath Cheyenne Mountain in Colorado, and add labelled markers for the other places this episode visits.`,
        `Base those places on the episode: ${firstSentences(summary || paras[0] || '', 220)}`,
        `Show a cutaway style view of the underground base around the gate room, a compass rose and a small legend.`,
        `Style: hand-drawn cartography mixed with a science fiction mission briefing, muted colours with teal and gold accents, clean readable labels, widescreen 16:9, no photographs.`,
      ].join(' '),
    };
  }

  // ---- 4. NotebookLM slide deck prompt ---------------------------------
  let beats;
  if (paras.length >= 3) {
    beats = [
      firstSentences(paras[0], 200),
      firstSentences(paras[Math.floor(paras.length / 2)], 200),
      firstSentences(paras[paras.length - 1], 200),
    ];
  } else {
    const s = splitSentences(summary);
    beats = [s[0] || '', s[1] || s[0] || '', s[s.length - 1] || ''].map((x) => firstSentences(x, 200));
  }
  const charNames = (input.characters || []).map((c) => c.name).slice(0, 5).join(', ');
  const themesLine = (input.concepts || []).length
    ? `Themes and philosophy to draw out: ${input.concepts.join(', ')}.`
    : (input.arcs || []).length
      ? `Story arcs to draw out: ${input.arcs.join(', ')}.`
      : '';
  const worldLine = offWorld ? `Slide 6, the world: ${mainPlanet.name}.` : 'Slide 6, the world: Earth and Stargate Command.';
  const qs = (input.questions || []).map(cleanPromptText).filter(Boolean);
  const notebookPrompt = [
    `Make a slide deck about Stargate SG-1 ${code}, "${title}", using only the study sheet I added as a source. Do not add facts that are not in the source.`,
    `Slide 1, title slide: "${code}: ${title}, a Stargate SG-1 study deck".`,
    `Slides 2 to 4, the story in three beats: (1) ${beats[0]} (2) ${beats[1]} (3) ${beats[2]}`,
    charNames ? `Slide 5, main characters: ${charNames}.` : '',
    worldLine,
    themesLine,
    qs.length
      ? `Then one discussion slide for each of these study questions, with the question as the slide headline: ${qs.map((q, i) => `${i + 1}. ${q}`).join(' ')}`
      : '',
    `Keep every slide to a headline and at most three short bullet points, in plain language.`,
  ].filter(Boolean).join(' ');

  // ---- 5. NotebookLM audio overview prompt ------------------------------
  const focusLine = focus ? `The character to watch is ${focus.name}.` : '';
  const qsNumbered = qs.length
    ? qs.map((q, i) => `${i + 1}. ${q}`).join(' ')
    : '';
  const audioPrompt = [
    `Two hosts discuss Stargate SG-1 ${code}, "${title}", in a NotebookLM audio overview for a fan studying the series episode by episode. Use only the study sheet source. Do not add facts that are not in the source.`,
    `Open with the story in brief: ${story}`,
    focusLine,
    `The main world of the episode: ${offWorld ? mainPlanet.name : 'Earth and Stargate Command'}.`,
    themesLine,
    qsNumbered
      ? `Then work through these three study questions as discussion points, one at a time, talking each one through before moving on: ${qsNumbered}`
      : '',
    `End with one question for the listener to think about before the next episode.`,
    `Tone: warm, curious and plain spoken. No spoilers for later episodes.`,
  ].filter(Boolean).join(' ');
  const audioSteps = input.context === 'sheet'
    ? [
        'Keep this file: it is the source for the audio overview.',
        'Open NotebookLM, start a new notebook, and add this study sheet (.md) as a source.',
        'In the Studio panel, choose Audio Overview. Deep Dive gives the full two host discussion; Brief, Critique and Debate are the other formats if you want a shorter or sharper take.',
        'Tap customise, paste the prompt below, and generate.',
      ]
    : [
        'Download this episode\'s study sheet (.md) with the gold download button on this page.',
        'Open NotebookLM, start a new notebook, and add the .md file as a source.',
        'In the Studio panel, choose Audio Overview. Deep Dive gives the full two host discussion; Brief, Critique and Debate are the other formats if you want a shorter or sharper take.',
        'Tap customise, paste the prompt below, and generate.',
      ];

  // ---- 6. NotebookLM video overview prompt ------------------------------
  const videoPrompt = [
    `Make a narrated video overview of Stargate SG-1 ${code}, "${title}", using only the study sheet source. Do not add facts that are not in the source.`,
    `Open on the key scene: ${story}`,
    `Then introduce the main characters: ${charNames || 'the SG-1 team'}.`,
    `Then show the world: ${offWorld ? mainPlanet.name : 'Earth and Stargate Command'}.`,
    themesLine,
    `Visual style: cinematic science fiction, in-universe locations, uniforms and technology, deep teal and blue tones with warm highlights, dramatic lighting, photorealistic detail, and no likeness of any real actor.`,
    qsNumbered
      ? `Close with a final frame that shows these three study questions on screen as discussion prompts: ${qsNumbered}`
      : '',
    `Narration in plain language, paced for a viewer studying the episode.`,
  ].filter(Boolean).join(' ');
  const videoSteps = input.context === 'sheet'
    ? [
        'Keep this file: it is the source for the video overview.',
        'Open NotebookLM, start a new notebook, and add this study sheet (.md) as a source.',
        'In the Studio panel, choose Video Overview, tap customise, paste the prompt below, and generate.',
      ]
    : [
        'Download this episode\'s study sheet (.md) with the gold download button on this page.',
        'Open NotebookLM, start a new notebook, and add the .md file as a source.',
        'In the Studio panel, choose Video Overview, tap customise, paste the prompt below, and generate.',
      ];

  // ---- 7. Shorts pack -----------------------------------------------------
  // Hook: a real attributed quote where the data holds one, otherwise the
  // opening beat of the summary. Never an invented line.
  const hook = pickHook(input.quotes, summary);
  const hookCredit = hook.source === 'quote'
    ? (hook.speaker ? `${hook.speaker}, quoted in this episode` : 'a line from this episode')
    : 'the opening of the episode summary';
  const beatsText = beats.filter(Boolean).join(' ');
  const recapPrompt = [
    `Make a 60 second vertical short (9:16) recapping Stargate SG-1 ${code}, "${title}". Use only the facts in this episode's study sheet, which is attached or pasted with this prompt. Do not add facts that are not in the sheet.`,
    `Start with this hook as the exact first spoken line and the first on-screen text: "${hook.text}" (${hookCredit}).`,
    `Then structure the script as timed beats: 0 to 5 seconds, the hook. 5 to 20 seconds, the setup. 20 to 45 seconds, the turn and the stakes. 45 to 60 seconds, how it lands, ending with one study question as the closing on-screen text.`,
    `Base the beats on this story: ${beatsText}`,
    `For every beat, give three things: the spoken line, the on-screen text (five words or fewer), and a Nano Banana Pro keyframe image prompt for that beat (vertical 9:16, cinematic science fiction, in-universe characters and locations, no likeness of any real actor, no text in the image).`,
    `Keep the spoken script to about 130 words in total, in plain language.`,
  ].join(' ');
  const momentPrompt = [
    `Make one vertical short (9:16) about a single moment from Stargate SG-1 ${code}, "${title}": the key scene. ${story} ${settingLine}`,
    `Write a 30 to 45 second script: the hook line first, then the moment itself, then one line on why this moment matters to the series.`,
    `Give the on-screen text lines for the short, five words or fewer each.`,
    `Give one Nano Banana Pro keyframe image prompt for the moment (vertical 9:16, cinematic science fiction, in-universe characters and locations, dramatic lighting, no likeness of any real actor, no text in the image).`,
    `Finish with 3 title suggestions for the short and a one line caption for posting it.`,
    `Use only the facts in this prompt and the episode's study sheet. Do not invent dialogue or events.`,
  ].join(' ');

  const notebookSteps = input.context === 'sheet'
    ? [
        'Keep this file: it is the source for the deck.',
        'Open NotebookLM, start a new notebook, and add this study sheet (.md) as a source.',
        'In the Studio panel, choose Slide Deck, paste the prompt below as the custom instructions, and generate.',
      ]
    : [
        'Download this episode\'s study sheet (.md) with the gold download button on this page.',
        'Open NotebookLM, start a new notebook, and add the .md file as a source.',
        'In the Studio panel, choose Slide Deck, paste the prompt below as the custom instructions, and generate.',
      ];

  return {
    scene: { label: `Scene image: the key scene of ${code}`, prompt: scenePrompt },
    characters: characterPrompts,
    map,
    notebook: { prompt: notebookPrompt, steps: notebookSteps },
    audio: { prompt: audioPrompt, steps: audioSteps },
    video: { prompt: videoPrompt, steps: videoSteps },
    shorts: {
      hook,
      recap: { label: '60 second recap short', prompt: recapPrompt },
      moment: { label: 'One moment short: the key scene', prompt: momentPrompt },
    },
  };
}

/** Choose the hook line for the shorts pack: the strongest real quote in
 *  the episode data (attributed, mid length, spoken by someone), else the
 *  opening of the summary. Never fabricates a line. */
export function pickHook(quotes, summaryText) {
  const flat = (quotes || [])
    .map((q) => ({
      speaker: cleanPromptText(q && q.speaker ? q.speaker : ''),
      line: cleanPromptText(q && q.line ? q.line : ''),
    }))
    .filter((q) => q.line && !q.line.startsWith('('));
  let best = null;
  let bestScore = -Infinity;
  for (const q of flat) {
    const len = q.line.length;
    let score = 0;
    if (len >= 25 && len <= 140) score += 3;
    else if (len > 140 && len <= 220) score += 1;
    else if (len < 15) score -= 2;
    if (q.speaker) score += 2;
    if (/[!?]/.test(q.line)) score += 1;
    if (score > bestScore) { bestScore = score; best = q; }
  }
  if (best) return { text: best.line, speaker: best.speaker || null, source: 'quote' };
  return { text: firstSentences(summaryText || '', 180), speaker: null, source: 'summary' };
}

/** Flatten the export JSON's grouped quotes into { speaker, line } rows. */
export function flattenExportQuotes(rawQuotes) {
  const out = [];
  for (const group of Array.isArray(rawQuotes) ? rawQuotes : []) {
    for (const q of Array.isArray(group) ? group : [group]) {
      if (!q || !q.line) continue;
      const line = String(q.line).trim();
      if (!line) continue;
      if (!q.speaker && line.startsWith('(')) continue;
      out.push({ speaker: String(q.speaker || ''), line });
    }
  }
  return out;
}

/** Resolve a frontmatter name to its canonical library entry. */
export function resolveLibraryEntry(name, libByName, libBySlug) {
  const aliasSlug = NAME_ALIASES[name];
  if (aliasSlug && libBySlug && libBySlug.has(aliasSlug)) return libBySlug.get(aliasSlug);
  return libByName ? libByName.get(name) : undefined;
}

/** Assemble buildAiPrompts input from raw repo data shapes (used by the
 *  downloads generator and the validator, which both read the export JSON
 *  and the content frontmatter directly). */
export function assemblePromptInput({ fm, ep, questions, libByName, libBySlug, countsBySlug, context }) {
  const resolve = (name) => resolveLibraryEntry(name, libByName, libBySlug);
  const characters = (fm.characters || []).map((name) => {
    const lib = resolve(name);
    return {
      name,
      description: lib ? lib.description : null,
      faction: lib ? lib.faction : null,
      episodeCount: lib && countsBySlug ? (countsBySlug.get(lib.slug) || 0) : 0,
    };
  });
  let focusName = null;
  let best = -1;
  for (const c of characters) {
    if (c.episodeCount > best) { best = c.episodeCount; focusName = c.name; }
  }
  return {
    code: fm.code || ep.code,
    title: fm.title || ep.title,
    summary: ep.summary || ep.wikiSynopsis || '',
    plotParagraphs: cleanPlotParagraphs(ep.longPlot || ''),
    planets: (fm.planet || []).map((name) => {
      const lib = resolve(name);
      return {
        name,
        description: lib ? lib.description : null,
        detail: lib ? lib.detail : null,
        gateAddress: lib ? lib.gateAddress : null,
      };
    }),
    characters,
    races: (fm.races || []).map((name) => {
      const lib = resolve(name);
      return { name, description: lib ? lib.description : null };
    }),
    technology: fm.technology || [],
    arcs: fm.arc || [],
    concepts: fm.concepts || [],
    quotes: flattenExportQuotes(ep.quotes),
    questions: questions || [],
    focusName,
    context: context || 'site',
  };
}
