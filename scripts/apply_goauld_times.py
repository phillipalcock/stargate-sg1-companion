#!/usr/bin/env python3
"""Apply subtitle-matched times to Goa'uld lines.

A stored line time is replaced only when the line's exact words were found
in the episode's subtitle file (anchor.py stats) AND the match sits within
600 seconds of the line's paragraph anchor in the new timings override
(sanity check against false positives). Everything else keeps its stored
guide time and 'guide' basis, which renders as Estimate.

Usage: apply_goauld.py S01E02 [S01E03 ...]
"""
import json, os, sys

BASE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.expanduser("~/workspace/stargate-sg1-study-database")

for code in sys.argv[1:]:
    gpath = os.path.join(REPO, "src/data/goauld", code + ".json")
    spath = os.path.join(BASE, "anchor_stats", code + ".json")
    tpath = os.path.join(REPO, "src/data/timings", code + ".json")
    if not (os.path.exists(gpath) and os.path.exists(spath) and os.path.exists(tpath)):
        continue
    g = json.load(open(gpath))
    stats = json.load(open(spath))["stats"]
    override = json.load(open(tpath))
    matches = {m["text"]: m for m in stats.get("goauld", [])}
    changed = 0
    for ln in g.get("lines", []):
        m = matches.get(ln["text"])
        if not m or m.get("matched_time") is None:
            continue
        para = ln.get("para")
        anchor_t = None
        if isinstance(para, int) and para < len(override["paraStart"]):
            anchor_t = override["paraStart"][para]
        if anchor_t is not None and abs(m["matched_time"] - anchor_t) > 600:
            print(f"{code}: REJECT {ln['text'][:40]!r} match {m['matched_time']} vs para anchor {anchor_t}")
            continue
        if ln.get("timeBasis") != "subtitle" or ln.get("time") != round(m["matched_time"]):
            ln["time"] = round(m["matched_time"])
            ln["timeBasis"] = "subtitle"
            changed += 1
            print(f"{code}: {ln['text'][:40]!r} -> {ln['time']} (subtitle)")
    if changed:
        with open(gpath, "w") as f:
            json.dump(g, f, indent=1, ensure_ascii=False)
    print(f"{code}: {changed} goauld line(s) updated, {len(g.get('lines', []))} total")
