import * as T from 'three'
import { clamp, lerp } from './core.js'

export const scene = new T.Scene()
export const camera = new T.PerspectiveCamera(53, innerWidth / innerHeight, 0.075, 6500)
export const uniforms = { clockTime: { value: 0 }, mirrorPass: { value: 0 } }
export let forest, heightField
const maps = {
  lightMapData: 'light.png',
  skyMap: 'sky.jpg',
  rockMap: 'rock_face_03.jpg',
  grassMap: 'rocky_terrain_02.jpg',
  soilMap: 'forest_ground_04.jpg',
  sandMap: 'gravelly_sand.jpg',
  cragMap: 'aerial_rocks_02.jpg',
  waveMap: 'ripples.png',
  barkMap: 'bark_willow.jpg',
  firMap: 'fir.png',
  sedgeMap: 'sedge.png',
}
export async function load(asset = (name) => '/maps/' + name) {
  let loaded = 0
  const loader = new T.TextureLoader()
  const data = async (name) => (await fetch(asset(name + '.bin'))).arrayBuffer()
  const [terrain, trees] = await Promise.all([
    data('height'),
    data('pines'),
    ...Object.entries(maps).map(async ([key, file]) => {
      const map = await loader.loadAsync(asset(file))
      if (!['firMap', 'sedgeMap', 'lightMapData'].includes(key)) map.wrapS = T.RepeatWrapping
      if (!['firMap', 'sedgeMap', 'lightMapData', 'skyMap'].includes(key)) map.wrapT = T.RepeatWrapping
      map.anisotropy = key === 'firMap' || key === 'sedgeMap' ? 1 : 2
      uniforms[key] = { value: map }
      document.querySelector('progress').value = ++loaded / Object.keys(maps).length
    }),
  ])
  heightField = new Int16Array(terrain)
  forest = new Float32Array(trees)
}
export function height(x, z) {
  const u = clamp(x + 1024, 0, 2047.999),
    v = clamp(z + 1024, 0, 2047.999)
  const i = Math.floor(u) + Math.floor(v) * 2049
  const a = u % 1,
    b = v % 1
  return (
    lerp(
      lerp(heightField[i], heightField[i + 1], a),
      lerp(heightField[i + 2049], heightField[i + 2050], a),
      b,
    ) / 64
  )
}
export const common = `
uniform float clockTime,mirrorPass;
uniform sampler2D lightMapData,skyMap,rockMap,grassMap,soilMap,sandMap,cragMap,waveMap,barkMap,firMap,sedgeMap;
const vec3 sun=vec3(-.95106,.30902,0.);
vec3 land(vec2 p){return texture2D(lightMapData,vec2(.5)+vec2(p.x,-p.y)/2049.).rgb;}
vec3 air(vec3 col,vec3 p){
  vec3 ray=p-cameraPosition;
  float dist=length(ray);
  float glow=pow(max(dot(ray/dist,sun),0.),4.);
  float density=.00124*(1.+.75*glow)*(.68+.65*exp(-max(0.,p.y)*.011));
  vec3 haze=mix(vec3(.65,.762,.861),vec3(1.,.856,.691),glow);
  return mix(col,haze,1.-exp(-density*dist));
}
vec3 daylight(vec3 n,float s){
  return vec3(.39,.465,.56)*(.8+.2*n.y)+vec3(1.04,.849,.613)*sqrt(max(0.,dot(n,sun)))*s;
}
`
export function shader(vs, fs, extra = {}) {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: common + vs,
    fragmentShader: common + fs,
    ...extra,
  })
}
export function terrain(build) {
  const mat = shader(
    `
    varying vec3 p,n;
    void main(){
      p=position;
      n=normal;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    varying vec3 p,n;
    #ifdef PLAYER
      uniform mat4 hikerLight;
      uniform sampler2D hikerDepth;
      float shade(vec3 point){
        vec3 proj=(hikerLight*vec4(point,1.)).xyz*.5+.5;
        if(any(greaterThan(abs(proj-.5),vec3(.499))))return 0.;
        float mask=0.;
        for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
          mask+=step(texture2D(hikerDepth,proj.xy+vec2(x,y)*.0055).r+.001,proj.z);
        }
        return mask/9.;
      }
    #endif
    void main(){
      if(mirrorPass>.5 && p.y<0.) discard;
      vec3 N=normalize(n);
      vec2 q=p.xz;
      vec3 m=land(q);
      vec3 grass=texture2D(grassMap,q*.19).rgb;
      vec3 earth=texture2D(soilMap,q*.29).rgb;
      float grain=texture2D(cragMap,q*.053).g;
      vec3 weights=N*N;
      vec2 rockUV=vec2(p.x+p.z*.7,p.y+p.z*.6);
      vec3 stone=texture2D(rockMap,rockUV*.11).rgb;
      float lichen=dot(weights,vec3(texture2D(cragMap,p.yz*.031).r,
        texture2D(cragMap,p.xz*.031).r,texture2D(cragMap,p.xy*.031).r));
      float fissure=texture2D(cragMap,vec2(p.x+.41*p.y,p.z-.38*p.y)*.049).r;
      float lum=(stone.r*.58+stone.g*.42)*(.61+lichen);
      vec3 rock=vec3(.88,.86,.85)*lum*(.48+.51*grain+.52*fissure);
      float snow=smoothstep(128.,192.,p.y+(N.y-.65)*101.+(grain-.42)*198.+26.*m.b);
      snow*=smoothstep(.15,.63,N.y+(lichen-.41)*1.12+(m.b-.46)*.47+(fissure-.4)*.32);
      vec3 alpine=mix(rock,vec3(1.08,1.15,1.21)*(.89+.18*lum),snow);
      float meadow=smoothstep(.17,.87,m.b+grain*.43);
      vec3 turf=grass*mix(vec3(1.27,1.22,.88),vec3(1.86,1.48,1.22),meadow);
      turf=mix(turf,earth*.79,smoothstep(.18,.83,m.g));
      float cliff=max(smoothstep(.13,.42,1.-N.y+.17*(.48-grain)),smoothstep(63.,124.,p.y+grain*49.));
      turf*=.76+grain*.41+m.b*.18;
      vec3 base=mix(turf,alpine,cliff);
      vec3 gravel=texture2D(sandMap,q*.24).rgb*vec3(.99,1.13,1.28)*(.62+grain);
      base=mix(gravel,base,smoothstep(.27,1.25,p.y+.8*(grain-.45)));
      base*=mix(.6,1.,smoothstep(-.06,.27,p.y));
      #ifdef PLAYER
        m.r*=1.-shade(p);
      #endif
      vec3 lit=base*daylight(N,m.r)*(1.-m.g*.41);
      lit=mix(lit,vec3(.93,.96,1.),snow*.22);
      lit=lit/(1.+max(vec3(0.),lit-.79)*.86);
      gl_FragColor=vec4(air(lit,p),1.);
    }`,
  )
  if (build) {
    mat.defines.PLAYER = 1
    return build(scene, mat, height)
  }
  // Coincident edges on every patch keep the shoreline continuous.
  for (let z = -1024; z < 512; z += 128) {
    for (let x = -1024; x < 1024; x += 128) {
      const step = x >= -384 && x < 384 && z >= -384 ? 1 : 2
      const size = 128 / step
      const g = new T.PlaneGeometry(128, 128, size, size)
      g.rotateX(-Math.PI / 2)
      g.translate(x + 64, 0, z + 64)
      const pos = g.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const a = pos.getX(i),
          b = pos.getZ(i)
        let h = height(a, b)
        if (Math.abs(a) === 384 && b % 2) h = (height(a, b - 1) + height(a, b + 1)) * 0.5
        if (b === -384 && a % 2) h = (height(a - 1, b) + height(a + 1, b)) * 0.5
        pos.setY(i, h)
        g.attributes.normal.setXYZ(
          i,
          height(a - 1, b) - height(a + 1, b),
          2,
          height(a, b - 1) - height(a, b + 1),
        )
      }
      const mesh = new T.Mesh(g, mat)
      scene.add(mesh)
    }
  }
}
export function sky() {
  const dome = new T.Mesh(
    new T.SphereGeometry(4200, 48, 24),
    shader(
      `
    varying vec3 dir;
    void main(){
      dir=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
    }`,
      `
    varying vec3 dir;
    void main(){
      vec3 d=normalize(dir);
      float y=asin(max(d.y,0.));
      float az=atan(d.z,-d.x)/6.283185;
      vec3 c=textureLod(skyMap,vec2(.612+az+.00005*clockTime,smoothstep(0.,.55,y)*(-.12)+y*.71+.006),0.).rgb;
      float halo=max(0.,dot(d,sun));
      c+=vec3(1.,.8,.52)*(.21*pow(halo,20.)+.52*pow(halo,490.)+pow(halo,8000.));
      gl_FragColor=vec4(c,1.);
    }`,
      { side: T.BackSide, depthWrite: false },
    ),
  )
  dome.frustumCulled = false
  dome.renderOrder = 6
  scene.add(dome)
}
