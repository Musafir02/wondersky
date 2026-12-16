import html
import json
import os
import sys
from pathlib import Path
from statistics import mean, median

import numpy as np
from PIL import Image

before, after = map(Path, sys.argv[1:3])
report = after / 'comparison.html'


def read(root):
    return {row['name']: row for row in json.loads((root / 'results.json').read_text())}


def metric(row, field):
    if field == 'main':
        return row['main']
    if field == 'wall':
        return median(row['ms'])
    if field == 'total':
        return mean(row['totals'])
    passes = row['gpuMs']
    if not passes or len(passes.get('main', [])) != len(row['ms']):
        return None
    if field == 'gpu':
        return median(passes['main'])
    return sum(sum(times) for times in passes.values()) / len(row['ms'])


def pair(a, b, integral):
    if a is None or b is None:
        return '<td>Unavailable</td>'
    fmt = ',.0f' if integral else '.2f'
    return f'<td>{a:{fmt}} → {b:{fmt}}</td>'


old, new = read(before), read(after)
assert old.keys() == new.keys()
fields = ['main', 'total', 'gpu', 'all', 'wall']
rows = []
images = []
changes = 0
pixels = 0
for name, ref in old.items():
    row = new[name]
    assert row['device'] == ref['device'] and row['frames'] == ref['frames']
    assert row['camera'] == ref['camera'], name
    files = [folder / (name + '.png') for folder in (before, after)]
    a, b = [np.array(Image.open(path).convert('RGBA'), dtype=np.int16) for path in files]
    assert a.shape == b.shape
    delta = np.abs(a - b)
    changed = int(np.any(delta, axis=-1).sum())
    changes += changed
    pixels += a.shape[0] * a.shape[1]
    cells = ''.join(pair(metric(ref, k), metric(row, k), i < 2) for i, k in enumerate(fields))
    label = html.escape(name.title())
    rows.append(f'<tr><th><a href="#{name}">{label}</a></th>{cells}<td>{changed:,}</td></tr>')
    urls = [html.escape(Path(os.path.relpath(file, after)).as_posix()) for file in files]
    images.append(f'<section id="{name}"><h2>{label}</h2><p>{a.shape[1]} × {a.shape[0]} · {changed:,} changed pixels · maximum channel difference {delta.max()}</p>'
                  f'<div><a href="{urls[0]}"><img loading="lazy" alt="Before" src="{urls[0]}"></a>'
                  f'<a href="{urls[1]}"><img loading="lazy" alt="After" src="{urls[1]}"></a></div></section>')
    print(name, ref['main'], row['main'], changed, int(delta.max()))
summary = []
for field in fields:
    values = [[metric(r, field) for r in dataset.values()] for dataset in (old, new)]
    if any(None in v for v in values):
        summary.append('<td>Unavailable</td>')
        continue
    x, y = map(mean, values)
    print(field, round(x, 3), round(y, 3), round(100 * (y / x - 1), 2), '%')
    summary.append(pair(x, y, field in fields[:2]).replace('</td>', f'<br>{100 * (y / x - 1):+.2f}%</td>'))
print('Changed pixels', changes, '/', pixels)
report.write_text(f"""<!doctype html><meta charset="utf-8"><title>Wondersky rendering comparison</title>
<style>
body{{margin:auto;padding:3vw;max-width:1450px;background:#101a20;color:#e6eeec;font:16px/1.5 system-ui}}
h1,h2{{font-family:Georgia,serif}}a{{color:#b5e2cc}}table{{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}}
td,th{{padding:.6em;text-align:right;border-bottom:1px solid #3a4c50;white-space:nowrap}}th:first-child{{text-align:left}}
section div{{display:grid;grid-template-columns:1fr 1fr;gap:1em}}img{{width:100%;height:auto}}article{{overflow:auto}}p{{color:#b6c9ce}}
</style><h1>Wondersky rendering comparison</h1>
<p>Before → after · {html.escape(str(row['device']))} · {row['frames']-3} measured ticks per camera after three warm-up ticks at a fixed 1/60 s simulation step.</p>
<p>Camera and projection matrices matched for all {len(rows)} views. {changes:,} of {pixels:,} final-frame pixels changed. Open any image at its original resolution.</p>
<article><table><tr><th>View</th><th>Main triangles</th><th>All triangles / frame</th><th>Main GPU ms</th><th>All GPU ms</th><th>Sync ms</th><th>Pixels changed</th></tr>
{''.join(rows)}<tr><th>Mean</th>{''.join(summary)}<td>{changes:,}</td></tr></table></article>
<p>Main triangles refer to the final frame. Main GPU and sync times are per-view medians. All-pass figures average every sampled frame including intermittent shadows and reflections. Sync time includes a blocking pixel readback and is unsuitable for estimating live FPS.</p>
{''.join(images)}""", encoding='utf-8')
if '--exact' in sys.argv and changes:
    raise SystemExit('Pixel comparison failed')
