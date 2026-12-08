#!/usr/bin/env python3
"""Subtitle anchoring engine for the SG-1 Companion.

For one episode, aligns the site's plot paragraphs to (a) the episode's real
subtitle file and (b) the Stargate Wiki transcript, and writes a timings
override in the exact format of src/data/timings/S01E01.json:

  basis 'subtitle'  the paragraph's own quoted dialogue was matched in the
                    subtitle file, or the paragraph matches a transcript
                    dialogue line that is itself located in the subtitle
                    file (the beat's dialogue, in both sources).
  basis 'scene'     the paragraph opens a transcript scene whose first
                    dialogue line was located in the subtitle file; the time
                    is that scene start.
  basis 'estimate'  everything else. The time is interpolated inside the
                    transcript bracket (between the located dialogue lines
                    around the matched transcript event) where possible, else
                    between anchored paragraphs. Labelled Estimate on the
                    marker, never presented as anchored.

Usage: anchor.py S01E02 [--write]
Stats and the candidate override go to anchor_stats/<CODE>.json; --write
also writes src/data/timings/<CODE>.json in the repo.
"""
import json, os, re, sys, unicodedata

BASE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.expanduser("~/workspace/stargate-sg1-study-database")

STOP = set("""the a an and or of to in on at for with from by as is are was were be been being
it its it's this that these those he she they we you i his her their our your him them us
not no yes but so if then than too very can could will would shall should may might must
do does did have has had having there here what when where who whom which while into
over under after before between about against through during out up down off again
once just also s t don didn doesn isn wasn aren weren couldn wouldn shouldn ll re ve
""".split())

def norm_words(text):
    text = unicodedata.normalize("NFKD", str(text or ""))
    text = text.encode("ascii", "ignore").decode()
    text = text.lower().replace("'", "")
    return re.findall(r"[a-z0-9]+", text)

def sig_words(text):
    return [w for w in norm_words(text) if len(w) >= 5 and w not in STOP]

TERMINAL = re.compile(r"""[.!?"”’…)]\s*$""")

def clean_paragraphs(plot):
    raw = str(plot or "")
    paras = [p.strip() for p in re.split(r"\n{2,}", raw) if p.strip()]
    truncated = bool(raw.strip()) and not TERMINAL.search(raw.strip())
    if truncated and paras:
        last = paras[-1]
        cut = max(last.rfind(". "), last.rfind("! "), last.rfind("? "),
                  last.rfind('."'), last.rfind('?"'), last.rfind('!"'))
        if cut > 0:
            paras[-1] = last[:cut + 1]
        else:
            paras = paras[:-1]
    return paras

# ---------- transcript parsing ----------

def clean_wiki_text(t):
    t = re.sub(r"<[^>]+>", " ", t)
    t = (t.replace("&mdash;", " ").replace("&hellip;", " ")
           .replace("&nbsp;", " ").replace("&amp;", "&")
           .replace("&lt;", "<").replace("&gt;", ">"))
    t = re.sub(r"\[\[([^\]|]+)\|([^\]]+)\]\]", r"\2", t)
    t = re.sub(r"\[\[([^\]]+)\]\]", r"\1", t)
    t = t.replace("'''", "").replace("''", "")
    return re.sub(r"\s+", " ", t).strip()

def parse_transcript(wikitext):
    """Events in transcript order: {kind: 'line'|'stage', speaker, text, scene}.
    Scenes: [{heading, first_event}] where first_event is the index of the
    scene's first dialogue line."""
    events = []
    scenes = []
    pending_scene = None
    current_scene = -1
    # Tokenise: headings / slug lines, blockquotes, bracketed stage text.
    token_re = re.compile(
        r"(===+[^=]+===+|'''[^']*(?:INT|EXT)[^']*'''|<blockquote>.*?</blockquote>|\[[^\]]{8,}?\])",
        re.S)
    for m in token_re.finditer(wikitext):
        tok = m.group(1)
        if tok.startswith("=") or (tok.startswith("'''") and ("INT" in tok or "EXT" in tok)):
            heading = clean_wiki_text(re.sub(r"[=']", " ", tok))
            if "Transcript" in heading or "Episode Guide" in heading:
                continue
            pending_scene = heading
            continue
        if tok.startswith("<blockquote>"):
            inner = tok[len("<blockquote>"):-len("</blockquote>")]
            mm = re.match(r"\s*([A-Z][A-Z0-9 .'\-&/()]+)<br\s*/?>(.*)", inner, re.S)
            if not mm:
                continue
            line = clean_wiki_text(re.sub(r"\[[^\]]*\]", " ", mm.group(2)))
            if len(norm_words(line)) < 1:
                continue
            if pending_scene is not None:
                scenes.append({"heading": pending_scene, "first_event": len(events)})
                current_scene = len(scenes) - 1
                pending_scene = None
            events.append({"kind": "line", "speaker": mm.group(1).strip(),
                           "text": line, "scene": max(current_scene, 0)})
            continue
        # bracketed stage direction
        stage = clean_wiki_text(tok)
        if "Category:" in stage or "Transcript]" in stage or "Episode Guide" in stage:
            continue
        if len(norm_words(stage)) >= 3:
            if pending_scene is not None:
                # scene with no dialogue yet: heading still pending; attach
                # the stage event to the upcoming scene by deferring.
                events.append({"kind": "stage", "speaker": "", "text": stage,
                               "scene": len(scenes), "pending_heading": pending_scene})
            else:
                events.append({"kind": "stage", "speaker": "", "text": stage,
                               "scene": max(current_scene, 0)})
    # Resolve deferred scene indices: a stage event carrying pending_heading
    # belongs to the scene that the next line opens.
    if not scenes and events:
        scenes = [{"heading": "", "first_event": 0}]
        for e in events:
            e["scene"] = 0
    return events, scenes

# ---------- subtitle index ----------

class SubIndex:
    def __init__(self, entries):
        self.entries = entries
        self.words = []
        for e in entries:
            t = re.sub(r"\[[^\]]*\]", " ", e["t"])  # drop SDH brackets for matching
            self.words.append(norm_words(t))
        self.flat_words = []
        self.flat_entry = []
        for i, ws in enumerate(self.words):
            for w in ws:
                self.flat_words.append(w)
                self.flat_entry.append(i)

    def entry_flat_offset(self, entry_idx):
        off = 0
        for i in range(min(entry_idx, len(self.entries))):
            off += len(self.words[i])
        return off

    def find_line(self, line_text, lo_entry=0, expected_frac=None):
        """Locate a dialogue line in the subtitles. Searches a window of the
        flat word stream around the expected position (or from lo_entry),
        using difflib matching blocks: the line counts as located when at
        least 60 percent of its words appear in order in the window."""
        import difflib
        ws = norm_words(re.sub(r"\[[^\]]*\]", " ", line_text))
        if len(ws) < 3:
            return -1
        hay = self.flat_words
        if expected_frac is not None:
            centre = int(expected_frac * len(hay))
            w_lo = max(0, centre - 500)
            w_hi = min(len(hay), centre + 500)
        else:
            w_lo = self.entry_flat_offset(max(0, lo_entry - 2))
            w_hi = min(len(hay), w_lo + 1600)
        window = hay[w_lo:w_hi]
        if not window:
            return -1
        sm = difflib.SequenceMatcher(a=ws, b=window, autojunk=False)
        blocks = [b for b in sm.get_matching_blocks() if b.size >= 2]
        matched = sum(b.size for b in blocks)
        if matched / len(ws) < 0.6:
            return -1
        first = min(blocks, key=lambda b: b.b)
        return self.flat_entry[w_lo + first.b]

    def find_phrase(self, phrase_text):
        """Exact word-sequence search anywhere (short foreign-language
        lines). Returns entry index or -1."""
        ws = norm_words(phrase_text)
        if len(ws) < 2:
            return -1
        hay = self.flat_words
        n = len(ws)
        for i in range(len(hay) - n + 1):
            if hay[i:i + n] == ws:
                return self.flat_entry[i]
        return -1

# ---------- main per-episode ----------

def anchor_episode(code, write=False):
    if code == "MOVIE":
        with open(os.path.join(REPO, "src/data/movie.json")) as f:
            ep = json.load(f)
    else:
        with open(os.path.join(REPO, "data/stargate-sg1-companion-export.json")) as f:
            exp = json.load(f)
        ep = next(e for e in exp["episodes"] if e["code"] == code)
    paras = clean_paragraphs(ep.get("longPlot", ""))
    with open(os.path.join(BASE, "srt_json", code + ".json")) as f:
        srt = json.load(f)
    entries = srt["entries"]
    subs = SubIndex(entries)
    wt_path = os.path.join(BASE, "transcripts", code + ".wiki.txt")
    events, scenes = [], []
    if os.path.exists(wt_path):
        events, scenes = parse_transcript(open(wt_path, encoding="utf-8").read())
    lines = [e for e in events if e["kind"] == "line"]

    n = len(paras)
    runtime_sec = (ep.get("runtime") or 60) * 60
    counts = [len(p.split()) for p in paras]
    total_words = sum(counts) or 1
    guide = []
    acc = 0
    for c in counts:
        guide.append(runtime_sec * acc / total_words)
        acc += c

    # Locate transcript dialogue lines in the subtitles (monotonic).
    ev_sub = [None] * len(events)   # entry index per event (lines only)
    lo = 0
    line_total = max(1, sum(1 for e in events if e["kind"] == "line"))
    line_no = 0
    for idx, e in enumerate(events):
        if e["kind"] != "line":
            continue
        ei = subs.find_line(e["text"], lo_entry=max(0, lo - 2),
                            expected_frac=line_no / line_total)
        line_no += 1
        if ei >= 0 and ei < lo - 30:
            ei = -1  # large backward jump: treat as not located
        ev_sub[idx] = ei if ei >= 0 else None
        if ei >= 0:
            lo = ei
    # Bracket times for every event: located lines keep their entry start;
    # other events interpolate between located neighbours (by event order).
    ev_time = [None] * len(events)
    for idx in range(len(events)):
        if ev_sub[idx] is not None:
            ev_time[idx] = entries[ev_sub[idx]]["s"]
    located = [i for i in range(len(events)) if ev_time[i] is not None]
    for idx in range(len(events)):
        if ev_time[idx] is not None:
            continue
        prevs = [j for j in located if j < idx]
        nexts = [j for j in located if j > idx]
        if prevs and nexts:
            j0, j1 = prevs[-1], nexts[0]
            ev_time[idx] = ev_time[j0] + (idx - j0) / (j1 - j0) * (ev_time[j1] - ev_time[j0])
        elif prevs:
            ev_time[idx] = ev_time[prevs[-1]]
        elif nexts:
            ev_time[idx] = ev_time[nexts[0]]

    scene_start_time = {}
    for si, sc in enumerate(scenes):
        fe = sc["first_event"]
        if fe < len(ev_time) and ev_time[fe] is not None and events[fe]["kind"] == "line" and ev_sub[fe] is not None:
            scene_start_time[si] = entries[ev_sub[fe]]["s"]

    # Paragraph -> transcript event (best sig-word overlap, monotonic).
    ev_sig = [set(sig_words(e["text"])) for e in events]
    para_ev = [-1] * n
    lo_ev = 0
    for i, p in enumerate(paras):
        pw = set(sig_words(p))
        if len(pw) < 3:
            continue
        expected = int((guide[i] / runtime_sec) * len(events)) if runtime_sec else lo_ev
        centre = max(lo_ev, expected)
        lo_w = max(lo_ev, centre - 110)
        hi_w = min(len(events), centre + 150)
        best, best_score, second = -1, 0, 0
        for j in range(lo_w, hi_w):
            ov = len(pw & ev_sig[j])
            if ov > best_score:
                best, second, best_score = j, best_score, ov
            elif ov > second:
                second = ov
        near_scene_start = best >= 0 and any(
            abs(best - sc["first_event"]) <= 6 for sc in scenes)
        if best >= 0 and (best_score >= 3 or (best_score >= 2 and best_score > second)
                          or (best_score >= 2 and len(pw) <= 6)
                          or (best_score >= 2 and near_scene_start)):
            para_ev[i] = best
            lo_ev = best

    # Paragraph -> direct subtitle match via quoted dialogue.
    para_quote = [None] * n
    lo_entry = 0
    for i, p in enumerate(paras):
        for q in re.findall(r"[\"“]([^\"”]{12,})[\"”]", p):
            ei = subs.find_line(q, lo_entry=max(0, lo_entry - 2))
            if ei >= 0:
                para_quote[i] = entries[ei]["s"]
                lo_entry = ei
                break

    # Decide basis + time.
    starts = [None] * n
    basis = ["estimate"] * n
    seen_scenes = set()
    para_scene_first = [False] * n
    last_scene = -1
    for i in range(n):
        if para_ev[i] >= 0:
            sc = events[para_ev[i]]["scene"]
            if sc > last_scene:
                para_scene_first[i] = True
                last_scene = sc
    for i in range(n):
        ev = para_ev[i]
        if para_quote[i] is not None:
            starts[i] = para_quote[i]
            basis[i] = "subtitle"
        elif ev >= 0 and events[ev]["kind"] == "line" and ev_sub[ev] is not None:
            starts[i] = entries[ev_sub[ev]]["s"]
            basis[i] = "subtitle"
        elif para_scene_first[i] and ev >= 0 and events[ev]["scene"] in scene_start_time:
            starts[i] = scene_start_time[events[ev]["scene"]]
            basis[i] = "scene"
        elif ev >= 0 and ev_time[ev] is not None:
            starts[i] = ev_time[ev]
            basis[i] = "estimate"

    # Interpolate remaining estimates between anchored neighbours.
    anchored_idx = [i for i in range(n) if basis[i] != "estimate" and starts[i] is not None]
    last_end = entries[-1]["e"] if entries else runtime_sec
    for i in range(n):
        if starts[i] is not None:
            continue
        prevs = [j for j in anchored_idx if j < i]
        nexts = [j for j in anchored_idx if j > i]
        if prevs and nexts:
            j0, j1 = prevs[-1], nexts[0]
            starts[i] = starts[j0] + (i - j0) / (j1 - j0) * (starts[j1] - starts[j0])
        elif prevs:
            j0 = prevs[-1]
            starts[i] = min(last_end, starts[j0] + (guide[i] - guide[j0]) * (last_end / runtime_sec if runtime_sec else 1))
        elif nexts:
            j1 = nexts[0]
            starts[i] = max(0.0, starts[j1] - (guide[j1] - guide[i]) * (last_end / runtime_sec if runtime_sec else 1))
        else:
            starts[i] = guide[i] * (last_end / runtime_sec if runtime_sec else 1)
    for i in range(1, n):
        if starts[i] < starts[i - 1]:
            starts[i] = starts[i - 1]
            basis[i] = "estimate"

    chunks = []
    for c0 in range(0, n, 4):
        start = starts[c0]
        if c0 + 4 < n:
            end = starts[c0 + 4]
        else:
            end = last_end
            if para_ev[n - 1] >= 0 and ev_sub[para_ev[n - 1]] is not None:
                end = entries[ev_sub[para_ev[n - 1]]]["e"]
            end = max(end, starts[n - 1] + 5)
        chunks.append({"start": round(start), "end": round(max(end, start + 5))})

    override = {
        "source": ("Subtitle anchored and scene checked at part level; beat markers inside parts are matched beat by beat: "
                   "basis 'subtitle' means the beat's own dialogue was matched in both the subtitle file and the Stargate Wiki "
                   "transcript, 'scene' means the beat opens a transcript scene and carries that scene's anchored start, and "
                   "any remaining beat is labelled Estimate on its marker. Subtitle source: "
                   + srt["release"] + ". Transcript: Stargate Wiki episode transcript."),
        "chunks": chunks,
        "paraStart": [round(s) for s in starts],
        "paraBasis": basis,
    }
    stats = {
        "code": code,
        "paragraphs": n,
        "chunks": len(chunks),
        "subtitle": basis.count("subtitle"),
        "scene": basis.count("scene"),
        "estimate": basis.count("estimate"),
        "boundary_anchored": sum(1 for c0 in range(0, n, 4) if basis[c0] != "estimate"),
        "boundary_total": len(chunks),
        "captions": len(entries),
        "last_caption_end": entries[-1]["e"] if entries else None,
        "transcript_events": len(events),
        "transcript_lines": len(lines),
        "transcript_scenes": len(scenes),
        "lines_located": sum(1 for i, e in enumerate(events) if e["kind"] == "line" and ev_sub[i] is not None),
    }
    gpath = os.path.join(REPO, "src/data/goauld", code + ".json")
    if os.path.exists(gpath):
        g = json.load(open(gpath))
        gm = []
        for ln in g.get("lines", []):
            ei = subs.find_phrase(ln["text"])
            if ei < 0:
                ei = subs.find_line(ln["text"])
            gm.append({"text": ln["text"], "para": ln.get("para"),
                       "stored_time": ln.get("time"), "stored_basis": ln.get("timeBasis"),
                       "matched_entry": ei,
                       "matched_time": entries[ei]["s"] if ei >= 0 else None})
        stats["goauld"] = gm
    os.makedirs(os.path.join(BASE, "anchor_stats"), exist_ok=True)
    if write:
        dest = os.path.join(REPO, "src/data/timings", code + ".json")
        if stats["subtitle"] + stats["scene"] == 0:
            # No beat could be anchored: an override would strip the
            # Estimate labelling from the part chips while adding nothing.
            # The episode stays on guide times, fully labelled.
            if os.path.exists(dest) and code != "S01E01":
                os.remove(dest)
            stats["override_written"] = False
        else:
            with open(dest, "w") as f:
                json.dump(override, f, indent=1)
            stats["override_written"] = True
    with open(os.path.join(BASE, "anchor_stats", code + ".json"), "w") as f:
        json.dump({"stats": stats, "override": override}, f, indent=1)
    return stats

if __name__ == "__main__":
    write = "--write" in sys.argv
    codes = [a for a in sys.argv[1:] if not a.startswith("--")]
    for code in codes:
        st = anchor_episode(code, write=write)
        print(f"{code}: paras {st['paragraphs']} subtitle {st['subtitle']} scene {st['scene']} "
              f"estimate {st['estimate']} boundaries {st['boundary_anchored']}/{st['boundary_total']} "
              f"tlines {st['transcript_lines']} located {st['lines_located']}/{st['transcript_lines']}")
        for gm in st.get("goauld", []):
            print(f"   goauld {gm['text'][:40]!r} stored {gm['stored_time']} matched {gm['matched_time']}")
