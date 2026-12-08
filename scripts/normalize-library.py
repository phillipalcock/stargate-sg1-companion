#!/usr/bin/env python3
"""One-off data normalization for the Companion library (Batch A).

- Merges duplicate library entries into canonical entries, unioning episode lists.
- Recategorises entries that are not planets out of the planet category.
- Recomputes episodeCount / firstEpisode / lastEpisode from the union of:
  the entry's own body episode list, and episodes whose frontmatter link
  arrays name the entry (or a known alias of it).
- Special case: Hank Landry is credited as "Henry Landry" in the export's
  appearances data; those episodes are real links from repo data.
Only repo data is used. No canon facts are created.
"""
import json, re, glob, os, sys

ROOT = os.path.join(os.path.dirname(__file__), '..')
LIB = os.path.join(ROOT, 'src', 'content', 'library')
EPS = os.path.join(ROOT, 'src', 'content', 'episodes')

MERGES = {
    'daniel-jackson': ['dr-daniel-jackson'],
    'cameron-mitchell': ['lt-colonel-cameron-mitchell'],
    'george-hammond': ['lt-gen-george-hammond'],
    'hank-landry': ['major-general-hank-landry'],
    'haktyl': ['haktyl-iii', 'haktyl-ll'],
}
ALIASES = {
    'daniel-jackson': ['Daniel Jackson', 'Dr. Daniel Jackson'],
    'cameron-mitchell': ['Cameron Mitchell', 'Lt. Colonel Cameron Mitchell'],
    'george-hammond': ['George Hammond', 'Lt. Gen. George Hammond'],
    'hank-landry': ['Hank Landry', 'Major General Hank Landry'],
    'haktyl': ["Hak'tyl", "Hak'tyl III", "Hak'tyl ll"],
}
RECATEGORISE = {
    'africa': 'location', 'atlantis': 'location', 'astral-diner': 'location',
    'eye-of-odin': 'location', 'morgans-planetary-circuit': 'location',
    'interstellar-cloud': 'location', 'sol': 'location',
    'unnamed-star': 'location', 'vorashs-sun': 'location',
    'shoranka-quadrant': 'location', 'nylus-sector': 'location',
    'junior': 'character',
}

def parse_entry(path):
    text = open(path).read()
    m = re.match(r'^---\n(.*?)\n---\n(.*)$', text, re.S)
    fm_raw, body = m.group(1), m.group(2)
    fm = {}
    for line in fm_raw.split('\n'):
        k, _, v = line.partition(':')
        fm[k.strip()] = v.strip().strip('"')
    codes = []
    em = re.search(r'## Episodes\s*\n(.*?)(?:\n## |\Z)', body, re.S)
    if em:
        codes = re.findall(r'S\d{2}E\d{2}', em.group(1))
    return fm, body, codes

def write_entry(path, fm, body, codes):
    codes = sorted(set(codes))
    fm['episodeCount'] = str(len(codes))
    fm['firstEpisode'] = f'"{codes[0]}"' if codes else '""'
    fm['lastEpisode'] = f'"{codes[-1]}"' if codes else '""'
    order = ['name', 'slug', 'category', 'actor', 'faction', 'gateAddress',
             'firstEpisode', 'lastEpisode', 'episodeCount']
    lines = []
    for k in order:
        v = fm.get(k, '')
        if k in ('episodeCount',):
            lines.append(f'{k}: {v}')
        elif v.startswith('"') or v == '':
            lines.append(f'{k}: {v if v else chr(34)*2}')
        else:
            lines.append(f'{k}: "{v}"')
    # body: replace or add the Episodes section
    if re.search(r'## Episodes\s*\n', body):
        body = re.sub(r'## Episodes\s*\n.*?(?=\n## |\Z)',
                      '## Episodes\n\n' + ', '.join(codes) + '\n', body, flags=re.S)
    elif codes:
        body = body.rstrip() + '\n\n## Episodes\n\n' + ', '.join(codes) + '\n'
    open(path, 'w').write('---\n' + '\n'.join(lines) + '\n---\n' + body.lstrip('\n'))

# Episode frontmatter name -> codes
name_to_codes = {}
for f in glob.glob(os.path.join(EPS, 's*.md')):
    head = open(f).read().split('---')[1]
    code = re.search(r'code: "(\S+)"', head).group(1)
    for arr in re.findall(r'(?:planet|characters|races|technology|arc|concepts): \[(.*?)\]', head):
        for nm in re.findall(r'"([^"]+)"', arr):
            name_to_codes.setdefault(nm, set()).add(code)

# Landry appearances from the export (credited as Henry Landry)
exp = json.load(open(os.path.join(ROOT, 'data', 'stargate-sg1-companion-export.json')))
landry_codes = set()
for e in exp['episodes']:
    for it in (e.get('appearances') or {}).get('characters', []):
        if isinstance(it, dict) and it.get('name') == 'Henry Landry' and not it.get('mentioned'):
            landry_codes.add(e['code'])

report = {'merged': {}, 'recategorised': {}, 'landry_codes': len(landry_codes)}

# Merges
for canon, dups in MERGES.items():
    cpath = os.path.join(LIB, canon + '.md')
    fm, body, codes = parse_entry(cpath)
    all_codes = set(codes)
    for d in dups:
        dfm, dbody, dcodes = parse_entry(os.path.join(LIB, d + '.md'))
        all_codes |= set(dcodes)
        os.remove(os.path.join(LIB, d + '.md'))
        report['merged'][d] = canon
    for alias in ALIASES.get(canon, []):
        all_codes |= name_to_codes.get(alias, set())
    if canon == 'hank-landry':
        all_codes |= landry_codes
    write_entry(cpath, fm, body, sorted(all_codes))
    report['merged'][canon + ' (final count)'] = len(all_codes)

# Recategorise + recompute counts for every entry from frontmatter matches
for path in sorted(glob.glob(os.path.join(LIB, '*.md'))):
    slug = os.path.basename(path)[:-3]
    fm, body, codes = parse_entry(path)
    if slug in RECATEGORISE:
        fm['category'] = RECATEGORISE[slug]
        report['recategorised'][slug] = RECATEGORISE[slug]
    all_codes = set(codes) | name_to_codes.get(fm['name'], set())
    if slug in ALIASES:
        for alias in ALIASES[slug]:
            all_codes |= name_to_codes.get(alias, set())
    if slug == 'hank-landry':
        all_codes |= landry_codes
    write_entry(path, fm, body, sorted(all_codes))

print(json.dumps(report, indent=1))
zero = []
for path in sorted(glob.glob(os.path.join(LIB, '*.md'))):
    fm, _, _ = parse_entry(path)
    if fm.get('episodeCount') == '0':
        zero.append(fm['name'])
print('ZERO-COUNT entries remaining:', len(zero), zero)
