import * as T from 'three'
import { gradePaths, north } from '../game/east-paths.js'
import { sculptBlackpine } from '../game/blackpine.js'
import { sculptAlpine, lake } from '../game/alpine.js'
import { clamp, lerp } from './core.js'
import { sculptRegions, clearRegion, regionalForest } from '../game/regions.js'
import { sculptGorge, clearGorge, inGorge, gorgeX, gorgeZ, lip } from '../game/gorge-terrain.js'

export const scene = new T.Scene()
export const camera = new T.PerspectiveCamera(53, innerWidth / innerHeight, 0.075, 6500)
export const uniforms = {
  clockTime: { value: 0 },
  mirrorPass: { value: 0 },
  sun: { value: new T.Vector3(-0.951, 0.309, 0) },
  lightTint: { value: new T.Vector3(1, 1, 1) },
  hazeColor: { value: new T.Vector3(0.65, 0.762, 0.861) },
  skyState: { value: new T.Vector4(1, 0, 0, 0) },
  mist: { value: 0 },
  strike: { value: 0 },
}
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
  sculptGorge(heightField)
  const paths = sculptRegions(heightField)
  sculptAlpine(heightField)
  sculptBlackpine(heightField)
  const alpine = new T.DataTexture(gradePaths(heightField), 1024, 1024)
  alpine.magFilter = T.LinearFilter
  alpine.minFilter = T.LinearMipmapLinearFilter
  alpine.generateMipmaps = alpine.needsUpdate = true
  uniforms.alpinePaths = { value: alpine }
  const pathsMap = new T.DataTexture(paths.data, paths.width, paths.depth)
  pathsMap.magFilter = T.LinearFilter
  pathsMap.minFilter = T.LinearMipmapLinearFilter
  pathsMap.generateMipmaps = pathsMap.needsUpdate = true
  uniforms.paths = { value: pathsMap }
  forest = new Float32Array(trees)
  let count = 0
  for (let i = 0; i < forest.length; i += 4) {
    const x = forest[i], z = forest[i + 1]
    if ((x > 130 && x < 495 && z > 12 && z < 373 && (height(x,z) < 1 || (z < 205 && x < 460))) ||
        (x > 495 && x < 947 && z < -527 && z > -895) || clearRegion(x, z) || clearGorge(x, z) || (inGorge(x, z) && height(x, z) < 0)) continue
    forest.copyWithin(count, i, i + 4)
    count += 4
  }
  forest = regionalForest(forest.subarray(0, count), height)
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
uniform vec3 sun,lightTint,hazeColor;
uniform vec4 skyState; // daylight, sunset, clouds, lightning
uniform float mist, strike;
#if defined(PLAYER) || defined(GRASS) || defined(HIKER)
uniform mat4 stoneLight;
uniform highp sampler2DShadow stoneDepth;
float sunshine(vec3 p){
  if(p.x < -435. || p.x > 490. || p.z < -145. || p.z > 350.) return 1.;
  vec3 q=(stoneLight*vec4(p,1.)).xyz*.5+.5;
  if(any(greaterThan(abs(q-.5),vec3(.498))))return 1.;
  vec2 texel=1./vec2(textureSize(stoneDepth,0));
  float lit=0.;
  for(int i=0;i<2;i++) for(int j=0;j<2;j++)
    lit+=texture(stoneDepth,vec3(q.xy+(vec2(float(i),float(j))-.5)*texel,q.z-.00017));
  return lit*.25;
}
#endif
vec3 lightDirection(){return sun.y < 0. ? -sun : sun;}
float fogAmount(float dist,float altitude){
  return 1.-exp(-mist*dist*(.58+.56*exp(-max(altitude,0.)*.017)));
}
vec3 land(vec2 p){
  vec3 mask=texture2D(lightMapData,vec2(.5)+vec2(p.x,-p.y)/2049.).rgb;
  float highland=1.-smoothstep(83.,111.,length((p-vec2(-306.,-24.))*vec2(1.,1.15)));
  mask.rg=mix(mask.rg,vec2(.93,.08),highland*.91);
  float east=smoothstep(100.,178.,p.x)*(1.-smoothstep(450.,520.,p.x))*smoothstep(0.,65.,p.y)*(1.-smoothstep(285.,370.,p.y));
  mask.rg=mix(mask.rg,vec2(.91,.04),east);
  return mask;
}
vec3 air(vec3 col,vec3 p){
  vec3 ray=p-cameraPosition;
  float dist=length(ray);
  float glow=pow(max(dot(ray/dist,sun),0.),4.);
  float density=.00124*(1.+.75*glow)*(.68+.65*exp(-max(0.,p.y)*.011));
  vec3 haze=mix(hazeColor,vec3(1.,.856,.691)*lightTint,glow*skyState.x*(1.-skyState.z));
  vec3 lit=mix(col*lightTint,haze,1.-exp(-density*dist));
  return mix(lit,hazeColor,fogAmount(dist,p.y));
}
vec3 daylight(vec3 n,float s){
  float beam=sqrt(max(0.,dot(n,lightDirection())))*s*smoothstep(0.,.13,abs(sun.y));
  vec3 clear=vec3(.39,.465,.56)*(.8+.2*n.y)+vec3(1.04,.849,.613)*beam;
  return mix(clear,vec3(.68,.74,.81)*(.7+.3*n.y),skyState.z*.85);
}
`
const playerShadow = `
    #if defined(PLAYER) || defined(HIKER)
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
`
export function shader(vs, fs, extra = {}) {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: common + vs,
    fragmentShader: common + playerShadow + fs,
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
    uniform sampler2D paths,alpinePaths;
    void main(){
      if(mirrorPass>.5 && p.y<(cameraPosition.x>380. && cameraPosition.z< -390. ? ${lake.level}. : 0.)) discard;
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
      vec2 stream=q-vec2(${gorgeX}.0,${gorgeZ}.0);
      if(abs(stream.x)<19. && stream.y<0. && stream.y>-48.){
        float bank=1.-smoothstep(.2,2.7,abs(p.y-${lip}.0)+.6*grain);
        base=mix(base,mix(gravel*.76,rock,grain),bank);
      }
      base=mix(gravel,base,smoothstep(.27,1.25,p.y+.8*(grain-.45)));
      base*=mix(.6,1.,smoothstep(-.06,.27,p.y));
      #ifdef PLAYER
        vec2 pathUV=(q+vec2(448.,128.))/vec2(512.,256.);
        float path=texture2D(paths,pathUV+.002*(earth.rg-.4)).a;
        if(q.x>51.){
          vec2 uv=(q+vec2(0.,${north}.)+(earth.rg-.4)*1.6)/1024.;
          path=max(path,texture2D(alpinePaths,uv).a);
        }
        float lawn=1.-smoothstep(32.,50.,length((q-vec2(786.,-664.))*vec2(1.,.92))+grain*6.);
        base=mix(base,turf*vec3(1.12,1.32,.87),lawn);
        snow*=1.-lawn;
        float area=1.-smoothstep(.85,1.,length((q-vec2(-306.,-24.))/vec2(116.,96.)));
        float village=1.-smoothstep(.6,1.,length((q-vec2(-36.,52.))/vec2(95.,88.)));
        base*=mix(vec3(1.),vec3(1.05,1.28,.86),max(area,village)*(1.-cliff));
        base=mix(base,mix(gravel*vec3(1.21,.98,.78),earth,.27),smoothstep(.18,.97,path+.36*(grain-.45))*smoothstep(.24,1.,p.y));
        if(q.x>51. && p.y>82.)base=mix(base,mix(rock,vec3(.39,.31,.24),.54)*(.86+grain*.33),path*.86);
        m.r*=sunshine(p+N*.17)*(1.-shade(p));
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
    float hash(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float stars(vec3 d){
      vec2 p=d.xz/(1.+d.y)*240.;
      float seed=hash(floor(p));
      float radius=.055+.115*hash(floor(p)+17.);
      return step(.982,seed)*(1.-smoothstep(.01,radius,length(fract(p)-.5)));
    }
    void main(){
      vec3 d=normalize(dir);
      float y=asin(clamp(d.y,0.,1.));
      float az=atan(d.z,-d.x)/6.283185;
      float day=skyState.x, dusk=skyState.y, cloud=skyState.z;
      vec2 uvSky=vec2(fract(.612+az+.00005*clockTime),smoothstep(0.,.55,y)*(-.12)+y*.71+.006);
      vec3 photo=textureLod(skyMap,uvSky,0.).rgb;
      vec3 night=mix(vec3(.105,.17,.295),vec3(.012,.026,.084),smoothstep(0.,1.,y));
      night+=photo*.078+stars(d)*smoothstep(.02,.25,y)*.92;
      float moon=length(d+sun);
      night+=vec3(.76,.875,1.)*(1.-smoothstep(.022,.024,moon)+.24*exp(-moon*12.));
      vec3 c=mix(night,photo,day);
      float halo=max(0.,dot(d,sun));
      vec3 sunset=mix(vec3(1.,.48,.23),vec3(.26,.247,.45),smoothstep(0.,.61,y));
      c=mix(c,sunset*(.56+.57*photo),dusk*(.68+.28*halo));
      c+=vec3(1.,.79,.49)*(.21*pow(halo,20.)+.52*pow(halo,490.)+pow(halo,8000.))*day;
      vec3 clouds=(.23+photo*.62)*vec3(.84,.92,1.)*lightTint;
      c=mix(c,clouds,cloud);
      vec3 highlights=max(c-.79,vec3(0.));
      c=min(c,vec3(.79))+.225*(1.-exp(-highlights/.225));
      c=mix(c,hazeColor,exp(-y*mix(17.,2.,clamp(mist*50.,0.,1.))));
      if(skyState.w>0.){
        float x=atan(d.z,-d.x)-strike;
        x=atan(sin(x),cos(x));
        float bend=.022*sin(35.*y)+.01*sin(91.*y)+.004*sin(232.*y);
        float bolt=abs(x+bend-.14*y);
        float fork=abs(x-bend*.7+.46*(y-.34)-.05);
        float branch=(1.-smoothstep(.0005,.0025,fork))*smoothstep(.13,.32,y)*step(y,.34);
        float core=(1.-smoothstep(.001,.004,bolt))*(1.-smoothstep(.5,.68,y));
        c+=vec3(.68,.79,1.)*skyState.w*(.09+.25*exp(-abs(x)*5.)+
          .28*exp(-bolt*70.)+1.8*core+.85*branch);
      }
      gl_FragColor=vec4(c,1.);
    }`,
      { side: T.BackSide, depthWrite: false },
    ),
  )
  dome.frustumCulled = false
  dome.renderOrder = 6
  scene.add(dome)
}
