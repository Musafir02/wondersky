// node tools/compare-frames.mjs checks/before checks/low checks/medium
import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import assert from 'node:assert/strict'

const dirs = process.argv.slice(2)
assert.ok(dirs.length > 1)
const runs = await Promise.all(dirs.map(async dir => ({
  dir, ...JSON.parse(await readFile(dir + '/frames.json', 'utf8')),
})))
const [ref] = runs
const [width, height] = ref.viewport
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const names = ['still', 'turn']
const sections = []
for (const [index, view] of names.entries()) {
  const figures = [], rows = []
  let baseline
  for (const run of runs) {
    assert.equal(run.device, ref.device)
    assert.equal(run.frames, ref.frames)
    assert.deepEqual(run.viewport, ref.viewport)
    assert.deepEqual(run.captures[index].matrix, ref.captures[index].matrix)
    const stop = run.samples.map((sample, i) => sample.fps ? i : -1).filter(i => i >= 0)[index]
    const samples = run.samples.slice(stop + 1 - run.frames, stop + 1)
    const avg = field => Math.round(samples.reduce((sum, row) => sum + row[field], 0) / run.frames)
    const { fps, width: w, height: h } = samples.at(-1)
    baseline ??= fps
    const label = escape(basename(run.dir))
    const png = await readFile(run.dir + '/' + view + '.png')
    assert.equal(png.readUInt32BE(16), run.samples[stop + 1].width)
    assert.equal(png.readUInt32BE(20), run.samples[stop + 1].height)
    const metrics = [label, w + ' × ' + h, fps.toFixed(3), (fps / baseline).toFixed(2) + '×', Math.round(1000 / fps), avg('triangles').toLocaleString('en-US'), avg('calls')]
    console.log(view, ...metrics)
    rows.push('<tr>' + metrics.map(v => '<td>' + v + '</td>').join('') + '</tr>')
    figures.push(`<figure><figcaption>${label} · ${w} × ${h}</figcaption><img width="${width}" height="${height}" alt="${label} ${view}" src="data:image/png;base64,${png.toString('base64')}"></figure>`)
  }
  sections.push(`<section><h2>${index ? 'Turning right' : 'Stationary'}</h2>
    <div class="table"><table><thead><tr><th>Version</th><th>Internal pixels</th><th>FPS</th><th>Relative FPS</th><th>ms/frame</th><th>Triangles</th><th>Draws</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table></div><div class="images">${figures.join('')}</div></section>`)
}
await writeFile(dirs.at(-1) + '/comparison.html', `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wondersky · Frame comparison</title>
<style>
body{font:16px/1.55 system-ui;background:#11272b;color:#edf6f2;margin:auto;padding:3vw;max-width:1420px}
h1,h2,figcaption{font-family:Georgia,serif;color:#ffdc8a}h1{font-size:2.2rem}p{max-width:78ch}
.table{overflow:auto}table{border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:8px 16px;border-bottom:1px solid #49635d;text-align:right;white-space:nowrap}
th:first-child,td:first-child{text-align:left;text-transform:capitalize}
label{display:inline-flex;align-items:center;margin-top:16px;gap:12px}select{padding:6px 12px;border-radius:6px;background:#19363b;color:inherit;font:inherit;border:1px solid #49635d}
.images{display:flex;flex-wrap:wrap;gap:18px;margin:20px 0 52px}
figure{margin:0;max-width:100%}img{max-width:100%;height:auto}figcaption{padding:8px 0;font-size:1.2rem;text-transform:capitalize}
</style>
<h1>Wondersky · River Valley</h1>
<p>Chromium at ${width} × ${height} on ${escape(String(ref.device))}.</p>
<p>Each view uses ${ref.frames} animation frame intervals after a warm-up. Simulation advances by 1/60 s per frame. The screenshots use matching camera matrices and the same display size. The table averages all render passes per frame.</p>
<p>This short run measures browser frame cadence on this machine. Host load and shader compilation can affect timings. The numbers do not predict performance on another GPU.</p>
${sections.join('')}
<script>
for (const section of document.querySelectorAll('section')) {
  const gallery = section.querySelector('.images')
  const versions = Array.from(gallery.querySelectorAll('figure')).slice(1)
  const label = document.createElement('label')
  label.textContent = 'Compare the original with'
  const select = document.createElement('select')
  select.add(new Option('All versions'))
  for (const option of versions) select.add(new Option(option.querySelector('figcaption').textContent))
  select.onchange = () => versions.forEach((item, i) => {
    item.hidden = select.selectedIndex > 0 && select.selectedIndex !== i + 1
  })
  label.append(select)
  gallery.before(label)
}
</script>
</html>`)
