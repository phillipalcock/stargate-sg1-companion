#!/usr/bin/env python3
"""Find the cleaned-plot paragraph index for a phrase in an episode.

Usage: python3 scripts/para-find.py S01E01 "MacGyver"
Prints the 0-based paragraph index used by the site's data layers
(moments, goauld, references), replicating cleanPlot() in
src/lib/companion.ts. For the film use code MOVIE.
"""
import json, re, sys

ROOT = '/home/hatch/workspace/stargate-sg1-study-database'
exp = json.load(open(f'{ROOT}/data/stargate-sg1-companion-export.json'))
eps = {e['code']: e for e in exp['episodes']}
TERMINAL = re.compile(r'[.!?\"”’…)]\s*$')

def clean_plot(plot):
    truncated = bool(plot.strip()) and not TERMINAL.search(plot.strip())
    paras = [p.strip() for p in re.split(r'\n{2,}', plot or '') if p.strip()]
    if truncated and paras:
        last = paras[-1]
        cut = max(last.rfind('. '), last.rfind('! '), last.rfind('? '),
                  last.rfind('."'), last.rfind('?"'), last.rfind('!"'))
        if cut > 0:
            paras[-1] = last[:cut + 1]
        else:
            paras = paras[:-1]
    return paras

def main():
    code, phrase = sys.argv[1], sys.argv[2]
    if code == 'MOVIE':
        movie = json.load(open(f'{ROOT}/src/data/movie.json'))
        paras = clean_plot(movie['longPlot'])
    else:
        paras = clean_plot(eps[code]['longPlot'])
    hits = [i for i, p in enumerate(paras) if phrase.lower() in p.lower()]
    print(f'{code}: {len(paras)} paragraphs; phrase found in: {hits}')
    for i in hits:
        print(f'--- para {i}: {paras[i][:220]}')

if __name__ == '__main__':
    main()
