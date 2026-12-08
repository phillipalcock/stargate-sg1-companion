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

## Subtitle sources per season (anchoring rollout, 2026-12-08)

One source family per season, all from Subscene, recorded in each
episode's override `source` field:

- Season 1: Firestorm59, "Stargate SG-1 - Season 1 (Blu-ray)" OCR pack
  (subtitle id 2480373). File numbering treats Children of the Gods as a
  two parter, so files were mapped to site episode codes by title.
- Seasons 2 to 7: Treviso, DVD-NTSC "manually improved, retimed and
  refined" season packs (subtitle ids 3301226 to 3301232). Season 7's
  Lost City parts 1 and 2 share one combined file (S07E21E22).
- Seasons 8 to 10: Firestorm59 Blu-ray OCR season packs (subtitle ids
  2295962, 2481175, 2481247).

Cut check per season: each file's last caption was compared with the
episode's content length. Regular episodes end between about 41 and 46
minutes, the standard episode cut. The runtime printed in the episode
data (60) is the broadcast slot length, not a cut, so it was not
rewritten. The 1994 film is anchored from the Amazon WEB-DL retail
English track (Subscene, uploader tedi, subtitle id 2923362): last
caption 1:54:12 against the 121 minute theatrical runtime. The film's
Blu-ray subtitle packs are timed to the extended cut (last caption
about 2:03) and were not used. Season 7's pack holds Lost City parts 1
and 2 in one combined file; it was split at the Part 2 dialogue start,
and S07E22's override source states that its times are relative to the
start of Part 2 content.
