"""Embed the production game and compact textures into one local HTML file."""
import base64
import gzip
import io
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image

out = Path('Wondersky-Game.html')
dist = Path('dist')
html = (dist / 'index.html').read_text(encoding='utf8')
js = next((dist / 'assets').glob('index-*.js')).read_text(encoding="utf8")
css = next((dist / 'assets').glob('index-*.css')).read_text(encoding="utf8")
assets = {}
for path in sorted((dist / 'maps').iterdir()):
    name = path.name
    # Only pack assets requested by the compiled game.
    if path.suffix not in ('.bin', '.glb') and name not in js:
        continue
    if name == 'height.bin':
        # Separate low and high bytes of the signed altitude deltas.
        data = np.fromfile(path, '<i2')
        delta = np.diff(data, prepend=np.int16(0)).astype('<i2')
        raw = delta.view('u1').reshape(-1, 2).T.tobytes()
        payload = gzip.compress(raw, compresslevel=7, mtime=0)
    elif path.suffix in ('.bin', '.glb'):
        payload = gzip.compress(path.read_bytes(), mtime=0)
    else:
        im = Image.open(path)
        limits = {'fir.png': 1792, 'light.png': 1536}
        size = limits.get(name, 896)
        im.thumbnail((size, size), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=87 if name in ['fir.png', 'ripples.png'] else 81, method=4)
        payload = buf.getvalue()
    assets[name] = base64.b64encode(payload).decode()
    print(name, len(payload))

loader = """
async function unpackValley(assets) {
  window.wonderskyAssets = {}
  for(const [file,encoded] of Object.entries(assets)){
    const raw=atob(encoded)
    let bytes=new Uint8Array(raw.length)
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
    const binary=file.endsWith('.bin') || file.endsWith('.glb')
    if(binary){
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
      bytes=new Uint8Array(await new Response(stream).arrayBuffer())
      if(file==='height.bin'){
        const h=new Int16Array(bytes.length/2)
        for(let i=0,last=0;i<h.length;i++){
          last=h[i]=last+(bytes[i]|bytes[i+h.length]<<8)
        }
        bytes=h
      }
    }
    window.wonderskyAssets[file]=URL.createObjectURL(new Blob([bytes],{type:binary?'application/octet-stream':'image/webp'}))
  }
}
try {
  await unpackValley(ASSET_PAYLOAD)
} catch(error) {
  document.getElementById('loading').textContent='Open this file in a current WebGL 2 browser such as Chrome or Edge.'
  throw error
}
""".replace('ASSET_PAYLOAD', json.dumps(assets, separators=(',', ':')))
credits = '\n'.join(Path(p).read_text(encoding="utf8") for p in ('src/LICENSE', 'node_modules/three/LICENSE'))
html = re.sub(r'<link rel="stylesheet"[^>]+>', lambda _: '<style>'+css+'</style>', html)
html = re.sub(r'<script type="module"[^>]*></script>', '', html)
script = (loader + '\n' + js).replace('</script', '<\\/script')
html = html.replace('</body>', '<!--\n'+credits+'\n-->\n<script type="module">'+script+'</script>\n</body>')
out.write_text(html, encoding="utf8")
print(out, out.stat().st_size)

