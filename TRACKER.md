# Stargate SG-1 Companion: build tracker

**Run completion: about 68 percent.** Updated at every commit from 2026-12-08.
Site: https://stargate-sg1-companion.vercel.app · Repo: phillipalcock/stargate-sg1-companion · 596 pages, build passing, validator passing with only the standing warnings logged below.

## Batches

| Batch | Status | Verified against |
|---|---|---|
| AI Studio cards (scene, character, map, deck prompts) | Done | Validator counts 1,061 prompts; live episode pages |
| Batch I: audio overview, video overview, shorts pack cards | Done | Validator: 213 of each; live S01E01, S05E11, S10E20; live .md download |
| Fix 1: Highlight reading repair | Done | Puppeteer acceptance on built S01E01 (click, next, auto-advance, unwrap all pass) |
| Fix 2: timestamps | Done for S01E01, queued for the rest | Subtitle plus transcript scene anchoring; beat level audit below |
| Fix 3: transcript links | Done | Stargate Wiki pattern verified for all 213 (192 direct, 21 via episode page) |
| Explained plot (Phil's template) | Done | 714 titled parts, 5,164 bullets; Phil's exemplar verbatim as S01E01 Part 1 |
| The original movie (1994) | Done | Live /movie/ 200 with all sections; S01E01 previous card; Start Here step zero |
| Character faces | Done, with a deviation | 27 real TVMaze faces, 1 placeholder (Junior); images hotlinked from TVMaze because the push route takes text only (see Defects) |
| Moments system (major lines, character moments) | Done for S01E01; series derivation partial | Phil's flags all placed; crisis derived series wide; major lines auto-derivation still queued |
| Actor names in every section | Done | Validator spot checks S01E01 Parts 1 and 6 pass; sweep defects fixed 2026-12-08 (see Defects 4 to 6) |
| Sidelines (8 series threads) | Done | 104 of 213 episodes rule tagged; /sidelines/ index and per-sideline pages live |
| The Crisis (one per episode) | Done | 1 hand flagged (S01E01), 200 rule derived, 12 documented exceptions |
| Backstory inserts | Done | 632 inserts (3 hand written for S01E01, 629 generated from library first appearances) |
| Goa'uld full pass (all 213) | Done | All 214 units checked (validator: 56 units with lines, 279 lines: 88 with a sourced translation, 191 with no published translation; 158 checked with none spoken; 0 unchecked). Every transcript read in full or by a stated fallback (GateWorld for S09E03 and S09E18, IMSDb for S05E12 and S09E08). Spelling variants never counted as dictionary matches; near entries explained in line notes. Two coordinator fixes during verification: S07E04 chunk labels corrected to the plot part convention, and S05E17 sourcesChecked reworded to state its actual partial-read method |
| Before You Watch briefing (cold open, catch-up, one to watch, motivations, music) | Done | Validator: cold open 214 of 214 units, catch-up 214, one to watch on 99 episodes (124 flags), motivations on 183 episodes (371 lines), music documented for 19 units, series default line on the other 195. Catch-up built from prior episodes' summaries, returning faces and prior arc chapters only; the validator leak guard found no catch-up citing a later episode, and no briefing names the episode's Crisis. Spoiler acceptance read of S01E01, S05E11 and S10E20 briefings passed. New /music/ page (Arnold film score, Goldsmith series sound, five sourced albums, 19 documented episode score entries) linked from every briefing and the header nav. Briefing also at the top of every .md download sheet |
| Library deep enrichment (kills the stub debt) | Done | All 364 entries enriched from the Stargate Wiki: 275 planets, 28 characters (full backstories: before the series, arc by season, fate), 19 technology, 11 races, 11 locations, 12 concepts, 8 arcs. All 14 zero-link entries restored with verified episode lists (validator: 364 entries, 0 with zero links); Orilla profiled as a planet (Asgard homeworld, 3 episodes). 34 gate addresses added from wiki infoboxes. Residuals logged in Open items |
| Production files, References, Memes, This Comes Back callbacks | Queued | One combined fieldwork pass, not started |
| Watch-along mode shell, major events in gold, major lines auto-placement | Queued | Time chips and crisis/moments layers it depends on are in |
| Subtitle anchoring rollout (episodes beyond S01E01) | Queued | Method proven on S01E01; 212 episodes still on labelled estimates |
| Character moments on library character pages | Queued | Data model (moments files) supports it |

## Phil's flags (S01E01, in order flagged)

| Phil's time | His words | Anchored time found | Beat or line identified | Status |
|---|---|---|---|---|
| ~7:25 | O'Neill looking at the telescope; timings wrong | Telescope beat inside Part 5 (5:35 to 7:46); house scene starts 7:03 | Samuels arrives at O'Neill's house; O'Neill on the roof with the telescope | Placed; part times rebuilt from subtitles |
| ~13:02 | "he denied [disobeyed] orders, this sets up his character" | Orders read out 12:43; O'Neill's answer 13:00 | Hammond confronts O'Neill over the Abydos report | Placed as Character moment |
| ~13:52 | "the boss guy" says something about it being unburied; "another key moment" | 13:51 | Hammond: "But somehow, it got unburied." | Placed as Major line |
| ~14:25 | "General, you can't do that... I need to see that point highlighted" | 14:21 | O'Neill to Hammond over the Abydos bomb order | Placed as Major line AND Character moment |
| ~19:30 | "another key part in the first episode" (no description) | Dialling from 19:18; gate engages 19:47 | O'Neill's tissue box message: "He'll know this came from me and not from someone..." | Placed as Major line; identification stated for Phil's confirmation |
| ~20:31 | "they are waiting, so that needs to be highlighted" | "Now we wait" 20:27; Samuels' line 20:31 | Samuels: "What if the aliens get it?" during the wait for Daniel's answer | Placed as Major line |
| (briefing scene) | "I love that feminism with that lady just showing up the guy" | Entrance 22:58; line 24:53 | Carter: "Just because my reproductive organs are on the inside instead of the outside doesn't mean I can't handle whatever you can handle." | Placed as Character moment and as the seed of the Gender and the military sideline |
| ~37:33 | "the girl makes a good point, and it is NOT on the site" | Line at 37:33; deduction runs 37:12 to 37:33 | Carter's stellar drift point: "All the coordinates could have changed." The plot text credited the cartouche deduction to Daniel and Jack only | Gap closed: placed as Major line AND Character moment at plot paragraph 44 |
| ~39:03 | "the crisis, major problem moment" | [GUNS FIRING] at exactly 39:03 | Apophis's Jaffa attack the Abydonian camp mid celebration | Placed as The Crisis; the Crisis standard now covers every episode |
| ~40:09 | "I need backstory BEFORE it, see that" (Teal'c weapon line) | Line at 40:06 | Teal'c to Skaara, whose gun has jammed: "This is not your weapon. Where did you get it?" | Backstory insert placed immediately before the beat (paragraph 48); Backstory standard built |
| Part 11 timing | "Sam meets Daniel" timed ~33:39 in the beat markers, but they meet at the arrival | Meeting at 31:07 ("Dr. Jackson, I presume. I'm Dr. Samantha Carter.") | Beat markers corrected: Part 11 now reads 29:13, 29:26, 31:43, 31:07 (the meeting genuinely precedes the meal on screen; the plot prose orders them the other way) | Fixed; beat level audit standard set |
| Runtime | "S01E01 runs 1:37:06, so keep up to date" | Subtitle file's last caption (credits theme) ends 1:35:58; the remaining ~67 seconds is credits tail with no dialogue | The anchoring file matches Phil's original feature length cut (all 8 timed flags land within seconds, including 39:03 and 40:09; a Final Cut file would drift) | Site runtime corrected 120 to 97 minutes; cuts and two part broadcast history noted in the episode's trivia |

## Defects

| # | Defect | Found | Cause | Fix and verification |
|---|---|---|---|---|
| 1 | Proportional part times wrong (Part 1 claimed to 7:33; the telescope scene at 7:25 was already outside it) | Phil, live, 2026-12-07 | Chunk times were divided in proportion to text length | All 23 S01E01 parts re-anchored to subtitle dialogue matched through the transcript's scene structure; boundaries agree in both sources. Verified against Phil's checkpoints |
| 2 | Interpolated beat markers inside parts presented as times (Sam meets Daniel at ~33:39) | Phil, live, with screenshot | Beat times were interpolated within anchored parts | Beat level audit: every S01E01 beat is subtitle matched (19), scene anchored (22), or labelled Estimate on the marker itself (51). Validator reports the counts |
| 3 | Wrong-version subtitle risk for S01E01 | Phil's runtime data point, 2026-12-08 | Three cuts of the pilot exist | Verified the anchoring file against Phil's 1:37:06 cut (see flags table); timings README records the rule |
| 4 | Wrong actor attached to Carter: "Samantha Carter (Carmen Argenziano)" series wide | Verification sweep, 2026-12-08 | Surname surface "Carter" was registered first by Jacob Carter | Surname collisions resolve only when exactly one claimant is in the episode's cast. Verified: Carmen Argenziano count is 0 on S01E01, S05E11 and the film page; "Carter (Amanda Tapping)" renders |
| 5 | Actor brackets inserted inside longer words: "Daniel Jack (...)son", "Adria (...)" inside "Adrian", "Serpent Guard (...)s" | Verification sweep, 2026-12-08 | Surface regexes had no trailing word boundary | Trailing boundary added to all match patterns. Verified: no ")son" or ")s" mangling remains in built pages or downloads |
| 6 | "guard (Carlos Lauchu)s" on the film page | Verification sweep, 2026-12-08 | Cast string "Anubis, captain of Ra's guard" registered the surname "guard" | Cast names are cut at the first comma before registering. Verified clean on /movie/ |
| 7 | Highlight reading button inert on the live site | Phil, live, 2026-12-07 | Probable stale external module bundle in a tab held open across six deployments; the logic itself passed in a real browser | Highlight code moved to an inline classic script with a current-word readout and a no-text fallback message. Puppeteer acceptance passed 18 of 18 on built S01E01 |
| 8 | Character face images could not be pushed (27 JPEGs) | Faces batch | The connector push route accepts UTF-8 text only | Faces are served from their recorded TVMaze source URLs (the same pattern as episode stills); downloaded masters are kept locally and the data file records both. Placeholder for Junior ships as a text SVG |
| 9 | Two push interruptions (service restart; one HTTP 413) | 2026-12-08 | Platform restart; season packs too large in one push | Remote head checked before every retry; nothing double pushed. Packs now always split at 5 per push. Follow-up 2026-12-08 (restart run): the two season pack pushes that timed out on approval in the previous run (packs 1-5 and 6-10 carrying the actor annotation fixes) were pushed with Phil's approval: packs 1-5 at remote commit 26dd495f, packs 6-10 at 3c75bcbd (new head, verified by list_commits). Live check: season-02 pack on the live site shows "Samantha Carter (Amanda Tapping)" and every Carmen Argenziano mention is attached to Jacob Carter; the wrong pairing "Samantha Carter (Carmen Argenziano)" is absent live and in the local packs (0 in all 10) |
| 10 | Downloads sidelines section silently missing in its first commit | Self-check, 2026-12-08 | Insertion anchor string did not exist; the replace no-opped | Inserted against the real anchor and verified in the output files (106 sheets carry the section) |

## Open items and debts

- Truncated plots in source data (shown to the last complete sentence, noted on the page): S01E01, S07E21, S07E22, S08E05.
- Library enrichment residuals (2026-12-08): gate addresses still empty for most group 2 and group 3 planets (their fetches could not read the wiki infobox values; 34 addresses were added where readable: 18 in group 1, 16 in group 4). A follow-up pass with working API access can fill the rest; no address was invented. P3X-984's address holds five numbers as found in the data. The wiki gives Juna the same address as Altair; recorded as stated and noted in Juna's prose. Eskal and Heliopolis addresses contain point of origin glyph names in the wiki, so no clean numeric address exists; noted in their prose.
- Character verification debt: a Fandom 429 rate limit stopped fresh wiki fetches during the character pass. Daniel Jackson was verified against the full wiki page; the other 27 character entries were expanded from the site's existing wiki derived prose into the full backstory structure. A re-verification pass against the wiki is owed, fate claims for Hammond, Ba'al and Kinsey first.
- Race verification debt: Jaffa, Tok'ra, Nox and Tollan were written from existing entry prose, the export data and their linked episodes after search fetches failed; the other 7 races used wiki extracts. Re-verification of those 4 is owed.
- Amaunet sits in the planet category but the Stargate Wiki has no planet by that name; its page is the Goa'uld queen. The entry now explains that and profiles her story rather than inventing a world. Several other planet category entries are not planets (Shifu, Taonas, Tobin system, Void, Unnamed galaxy); their profiles say so plainly.
- Timings: 1 episode subtitle anchored (S01E01, all 23 parts; beats 19 subtitle, 22 scene, 51 labelled Estimate), 212 episodes on labelled estimates, film on estimates.
- Goa'uld: complete. 214 of 214 units checked, 0 unchecked.
- Crisis exceptions (no derivable crisis beat; documented, not forced): S01E08, S02E13, S02E14, S02E17, S03E05, S03E09, S03E11, S06E13, S07E20, S08E15, S08E19, S10E06.
- Sideline coverage: diplomacy 56 episodes, secrecy 16, humanity-machines 16, science-vs-military 15, false-gods 11, power 11, family-loss 7, gender-military 0 rule based (it grows from flagged moments; S01E01 carries it).
- Explained part titles: some rule titles are blunt (for example S01E01 Part 3, "As she grabs it despite her colleagues"). Titles are generated, not hand written.
- Phil's personal data (watched marks, ratings, study answers) remains at zero everywhere, by design.

## Verification log

- 2026-12-08 sweep (validator plus live pages): validator passes; counts: 714 parts with time chips; AI prompts 213 each of scene, audio, video, shorts, deck (422 character); faces 27 real, 1 placeholder; moments 12 in S01E01 (9 flagged by Phil); crisis 1 hand, 200 derived, 12 exceptions; backstory 632 inserts; sidelines 104 episodes tagged.
- Live checks 2026-12-08: S01E01 (all of Phil's flags render in flow, Goa'uld callouts in both views, Estimate labels on unaudited beats), the film page (Crisis, sidelines, Movie vs series, AI cards), S05E11 (Crisis, sideline, downloads link), S01E01.md download (moments, crisis, backstory, sidelines sections all present). The sweep found Defects 4 to 6, fixed the same day and re-verified in the built output before pushing.
- Library enrichment verification 2026-12-08: programmatic check of all 364 entries: episodeCount, firstEpisode and lastEpisode match each file's Episodes list (0 mismatches), 0 entries with zero links, no stub text remaining, no em or en dashes in any library file. Validator: "Library: 364 entries, 0 with zero links", validation passed with only the standing truncated plots warning. Build: 596 pages. Built library index contains all 14 restored entries; built Ha'tak page carries the full profile.
- Goa'uld pass verification 2026-12-08: validator reports 56 units with lines (279 lines: 88 translated, 191 no published translation), 158 checked with none, 0 unchecked; every line carries a time and a basis; all 214 data files parse and carry no em or en dashes. Live checks after the pushes: season packs 1-10 carry the fixed actor annotations (season 2 pack verified: Samantha Carter (Amanda Tapping), Carmen Argenziano only as Jacob Carter); S01E07 page shows its 10 Goa'uld lines in flow with Estimate labels; one episode page per remaining season checked live with its Goa'uld section rendering.
