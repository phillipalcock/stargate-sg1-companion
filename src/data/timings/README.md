# Per-episode timing overrides

If a JSON file named by episode code (for example `S01E01.json`) is placed here with a `chunks` array of `{start, end}` times in seconds and a `source` label, the episode page and downloads use those times instead of the proportional guide times, and the "guide" wording is dropped.

## Standing rules (Phil, 2026-12-08)

- The runtime printed for an episode is the full length of the version its
  timings were anchored to. Where versions differ materially, the episode's
  production details (trivia) note it.
- S01E01 Children of the Gods: Phil watches the original feature length cut,
  1:37:06, a single unit. Its timings follow that cut. The syndicated
  two parter and the 2009 Final Cut re-edit have different timings; a beat
  that cannot be found in the original cut is reported as not found, never
  force matched from another cut. The anchoring subtitle file (Subscene,
  Firestorm59 Blu-ray season pack, separate S01E01 file, 1,201 entries)
  ends with the credits theme caption at 1:35:58; the tail beyond that is
  credits with no dialogue.
