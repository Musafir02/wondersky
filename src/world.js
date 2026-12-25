import { quality, treeRange, multisampled } from '../game/quality.js'
import { cloudBanks } from './clouds.js'
import * as T from 'three'
import { gradePaths, north } from '../game/east-paths.js'
import { sculptBlackpine } from '../game/blackpine.js'
import { sculptAlpine, lake } from '../game/alpine.js'
import { sampleHeight } from './core.js'
import { sculptRegions, clearRegion, regionalForest } from '../game/regions.js'
import { sculptGorge, clearGorge, inGorge } from '../game/gorge-terrain.js'

export const scene = new T.Scene()
export const camera = new T.PerspectiveCamera(53, innerWidth / innerHeight, 0.075, 6500)
export const uniforms = {
  clockTime: { value: 0 },
  mirrorPass: { value: 0 },
  sun: { value: new T.Vector3(-0.951, 0.309, 0) },
  lowSun: { value: 0 },
  lightTint: { value: new T.Vector3(1, 1, 1) },
  hazeColor: { value: new T.Vector3(0.65, 0.762, 0.861) },
  skyState: { value: new T.Vector4(1, 0, 0, 0) },
  mist: { value: 0 },
  strike: { value: 0 },
}
export let forest, heightField
const maps = {
  lightMapData: 'light.png',
  rockMap: 'rock_face_03.jpg',
  sandMap: 'gravelly_sand.jpg',
  cragMap: 'aerial_rocks_02.jpg',
  waveMap: 'ripples.png',
  barkMap: 'bark_willow.jpg',
  barkNormal: 'bark_willow_normal.jpg',
  firMap: 'fir.png',
}
export async function load(asset = (name) => '/maps/' + name) {
  let loaded = 0
  uniforms.skyMap = { value: cloudBanks() }
  const loader = new T.TextureLoader()
  const data = async (name) => (await fetch(asset(name + '.bin'))).arrayBuffer()
  const [terrain, trees] = await Promise.all([
    data('height'),
    data('pines'),
    ...Object.entries(maps).map(async ([key, file]) => {
      const map = await loader.loadAsync(asset(file))
      if (!['firMap', 'lightMapData'].includes(key)) map.wrapS = T.RepeatWrapping
      if (!['firMap', 'lightMapData'].includes(key)) map.wrapT = T.RepeatWrapping
      map.anisotropy = ['sandMap', 'barkMap', 'rockMap'].includes(key) ? 4 : 2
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
  return sampleHeight(heightField, x, z)
}
export const regionalLight = `
// Hardware depth comparisons interpolate four neighbouring texels per tap.
float filteredLight(highp sampler2DShadow depths, vec3 q, float radius){
  #ifdef FAST_SHADOWS
    return texture(depths,q);
  #endif
  vec2 d=vec2(radius)/vec2(textureSize(depths,0));
  return .25*(texture(depths,vec3(q.xy+d,q.z))+texture(depths,vec3(q.xy-d,q.z))
             +texture(depths,vec3(q.xy+vec2(d.x,-d.y),q.z))
             +texture(depths,vec3(q.xy+vec2(-d.x,d.y),q.z)));
}
uniform mat4 stoneLight;
uniform highp sampler2DShadow stoneDepth;
uniform mat4 pineLight;
uniform highp sampler2DShadow pineDepth;
float canopyLight(vec3 p){
  vec3 q=(pineLight*vec4(p,1.)).xyz*.5+.5;
  vec3 edge=abs(q-.5);
  float border=max(max(edge.x,edge.y),edge.z);
  if(border>=.49) return 1.;
  q.z-=.00087;
  return mix(filteredLight(pineDepth,q,1.15),1.,.15+.85*smoothstep(.36,.49,border));
}
float stoneSun(vec3 p){
  vec3 q=(stoneLight*vec4(p,1.)).xyz*.5+.5;
  vec3 edge=abs(q-.5);
  float border=max(max(edge.x,edge.y),edge.z);
  if(border>=.498) return 1.;
  q.z-=.00017;
  return mix(filteredLight(stoneDepth,q,.62),1.,smoothstep(.47,.498,border));
}
float sunshine(vec3 p){
  return min(stoneSun(p),canopyLight(p));
}
`
export const common = `
uniform float clockTime,mirrorPass;
uniform sampler2D lightMapData,skyMap,rockMap,sandMap,cragMap,waveMap,barkMap,firMap;
uniform vec3 sun,lightTint,hazeColor;
uniform vec4 skyState; // daylight, sunset, clouds, lightning
uniform float mist, strike, lowSun;
#if defined(PLAYER) || defined(GAME) || defined(HIKER)
${regionalLight}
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
vec4 atmosphereAt(vec3 p){
  vec3 ray=p-cameraPosition;
  float dist=length(ray);
  float glow=pow(max(dot(ray/dist,sun),0.),4.);
  // Preserve foreground contrast, then separate successive ridges with sky light.
  float ridge=smoothstep(85.,490.,dist)*smoothstep(24.,155.,p.y);
  float valley=exp(-max(0.,p.y+cameraPosition.y)*.019);
  float density=.00157+.00079*ridge+.00076*valley+.00128*glow;
  vec3 horizon=mix(hazeColor,vec3(1.,.88,.69)*lightTint,glow*skyState.x*(1.-skyState.z));
  vec3 haze=mix(horizon*vec3(.7,.88,1.09),horizon,smoothstep(90.,710.,dist));
  float transmission=exp(-density*max(0.,dist-9.));
  float fog=fogAmount(dist,p.y);
  return vec4(mix(haze*(1.-transmission),hazeColor,fog),transmission*(1.-fog));
}
vec3 air(vec3 col,vec3 p){
  vec4 atmosphere=atmosphereAt(p);
  return col*lightTint*atmosphere.w+atmosphere.rgb;
}
// Broad moving shade unifies the grass and the slopes below the cloud banks.
float cloudLight(vec2 q){
  vec2 uv=q*.0015+vec2(-.0024,-.0008)*clockTime;
  float field=textureLod(waveMap,uv,3.).g;
  return 1.-.24*skyState.x*(1.-skyState.z)*smoothstep(.49,.63,field);
}
vec3 daylight(vec3 n,float s){
  float incidence=dot(n,lightDirection());
  float band=.43*smoothstep(-.18,.20,incidence)+.57*smoothstep(.06,.95,incidence);
  float beam=band*smoothstep(.0,.95,s)*smoothstep(0.,.15,abs(sun.y));
  vec3 skylight=mix(vec3(.48,.52,.65),vec3(.68,.81,1.),n.y*.5+.5);
  vec3 key=mix(vec3(.53,.36,.13),vec3(.63,.39,.11),lowSun);
  vec3 lit=skylight+key*beam;
  return mix(lit,vec3(.83,.9,.99)*(.85+.15*n.y),skyState.z*.86);
}
`
const playerShadow = `
    #if defined(PLAYER) || defined(HIKER) || defined(GAME)
      #ifdef FAST_SHADOWS
        uniform vec3 hikerFocus;
      #endif
      uniform mat4 hikerLight;
      uniform highp sampler2DShadow hikerDepth;
      float shade(vec3 point){
        #ifdef FAST_SHADOWS
          vec3 delta=point-hikerFocus+vec3(0.,1.05,0.);
          return .64*(1.-smoothstep(.05,.57,dot(delta.xz,delta.xz)))*(1.-smoothstep(.2,.8,abs(delta.y)));
        #endif
        vec3 q=(hikerLight*vec4(point,1.)).xyz*.5+.5;
        if(any(greaterThan(abs(q-.5),vec3(.49)))) return 0.;
        q.z-=.001;
        return 1.-filteredLight(hikerDepth,q,1.12);
      }
    #endif
`
// Without MSAA, fractional coverage would write a fully opaque fragment
// with a fractional alpha channel, leaving bright fringes in the canvas.
const coverage = `
float plantCoverage(float amount) {
  #ifdef CUTOUT
    if (amount < .48) discard;
    return 1.;
  #else
    return amount;
  #endif
}
`
export function shader(vs, fs, extra = {}) {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: common + vs,
    fragmentShader: common + playerShadow + coverage + fs,
    ...extra,
    defines: {
      TREE_RANGE: treeRange().toFixed(2),
      ...(quality < 2 ? { FAST_SHADOWS: 1 } : {}),
      ...(extra.alphaToCoverage && !multisampled ? { CUTOUT: 1 } : {}),
      ...extra.defines,
    },
  })
}
// Use the broad mineral bands across cliffs, loose boulders and the gorge.
export const stoneSurface = `
vec3 stoneColor(vec3 uv,vec3 w){
  vec3 pigment=texture2D(rockMap,uv.zy,2.).rgb*w.x+texture2D(rockMap,uv.xz,2.).rgb*w.y+texture2D(rockMap,uv.xy,2.).rgb*w.z;
  float vein=smoothstep(.38,.48,pigment.g);
  return mix(vec3(.40,.49,.64),vec3(.62,.67,.74),vein);
}
`
export const meadowColor = `
uniform sampler2D fieldGrain;
vec3 meadowTint(vec2 q,float warmth){
  float dry=textureLod(fieldGrain,(q*.052+.5)/256.,0.).r;
  float variation=textureLod(fieldGrain,(q*.31+.5)/256.,0.).r;
  float straw=smoothstep(.62,.83,dry*.67+variation*.22+warmth*.11);
  vec3 leaf=mix(vec3(.18,.53,.385),vec3(.57,.795,.235),smoothstep(.2,.83,variation*.43+dry*.57));
  return mix(leaf,vec3(.86,.77,.32),straw);
}
`

export function terrain(build) {
  const mat = shader(
    `
    varying vec3 p,n;
    #ifdef PLAYER
      attribute float bankMoisture;
      varying float dampness;
      uniform sampler2D canopyMap;
      varying vec2 canopy;
    #endif
    void main(){
      #ifdef PLAYER
        dampness=bankMoisture;
        vec2 treeUV=position.xz/2048.+.5;
        vec2 shadow=lightDirection().xz*(3.8/2048.);
        canopy.x=texture2D(canopyMap,treeUV).r;
        canopy.y=texture2D(canopyMap,treeUV+shadow).r;
      #endif
      p=position;
      n=normal;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    varying vec3 p,n;
    uniform sampler2D paths,alpinePaths;
    ${meadowColor}
    #ifdef PLAYER
      varying float dampness;
      varying vec2 canopy;
      uniform sampler2D contactMap;
      uniform vec3 contactUV;
    #endif
    ${stoneSurface}

    // One uneven, raised stone per occupied cell. Fade before it becomes subpixel.
    float pebbles(vec2 q, float coverage){
      vec2 cell=q*9.;
      vec3 seed=fract(floor(cell).xyx*vec3(.1031,.1030,.0973));
      seed+=dot(seed,seed.yzx+33.33);
      seed=fract((seed.xxy+seed.yzz)*seed.zyx);
      vec2 offset=fract(cell)-.5+(seed.xy-.5)*.38;
      offset.x+=offset.y*(seed.y-.5);
      offset.y*=1.+seed.x*.6;
      float radius=.12+.16*seed.y;
      float shape=1.-smoothstep(.05,.95,dot(offset,offset)/(radius*radius));
      return shape*smoothstep(seed.z,seed.z+.12,coverage);
    }
    void main(){
      if(mirrorPass>.5 && p.y<(cameraPosition.x>380. && cameraPosition.z< -390. ? ${lake.level}. : 0.)) discard;
      vec3 N=normalize(n);
      vec2 q=p.xz;
      vec3 m=land(q);
      float grain=texture2D(cragMap,q*.037,1.5).g;
      float sweep=texture2D(fieldGrain,(q*vec2(.31,.62)+.5)/256.).r;
      float brush=texture2D(fieldGrain,(q*vec2(1.1,3.2)+.5)/256.).r;
      float stroke=smoothstep(.48,.54,sweep*.74+brush*.26);
      vec3 weights=pow(abs(N),vec3(4.));
      weights/=dot(weights,vec3(1.));
      vec3 rock=stoneColor(p*.033,weights);
      float ledge=smoothstep(.46,.58,N.y+.28*(grain-.45));
      rock*=.86+.14*ledge+.09*stroke;
      float moss=ledge*(1.-smoothstep(46.,115.,p.y))*smoothstep(.44,.56,grain);
      rock=mix(rock,vec3(.37,.60,.41),moss*.66);
      float snow=smoothstep(127.,189.,p.y+(N.y-.65)*84.+(grain-.42)*110.+18.*m.b);
      snow*=smoothstep(.17,.46,N.y+(grain-.41)*.85);
      vec3 alpine=mix(rock,vec3(.90,.96,1.)*(.94+.055*stroke),snow);
      vec3 turf=meadowTint(q,m.b)*(.90+.075*stroke+.09*grain);
      float steep=smoothstep(.135,.35,1.-N.y+.2*(.48-grain));
      float cliff=max(steep,smoothstep(73.,128.,p.y+grain*39.));
      vec3 base=mix(turf,alpine,cliff);
      vec3 gravel=vec3(.90,.78,.57)*(.92+.07*stroke);
      float wet=0., trail=0., worn=0., lawn=0.;
      #ifdef PLAYER
        // Both route textures store the full footprint in alpha and wear in red.
        vec2 trailPos=q+.34*(vec2(sweep,brush)-.5)+.38*(grain-.45);
        vec2 pathUV=(trailPos+vec2(448.,128.))/vec2(512.,256.);
        vec2 villagePath=texture2D(paths,pathUV).ar;
        vec2 eastUV=(trailPos+vec2(0.,${north}.))/1024.;
        vec2 eastPath=texture2D(alpinePaths,eastUV).ar;
        villagePath*=1.-smoothstep(62.,64.,trailPos.x);
        eastPath*=smoothstep(50.,52.,trailPos.x);
        vec2 route=max(villagePath,eastPath);
        trail=smoothstep(.08,.86,route.x+.23*(grain-.45))*smoothstep(.17,.68,p.y);
        worn=smoothstep(.06,.76,route.y);
        lawn=1.-smoothstep(32.,50.,length((q-vec2(786.,-664.))*vec2(1.,.92))+grain*6.);
        base=mix(base,turf*vec3(1.05,1.06,1.12),lawn);
        snow*=1.-lawn;
        float area=1.-smoothstep(.85,1.,length((q-vec2(-306.,-24.))/vec2(116.,96.)));
        float village=1.-smoothstep(.6,1.,length((q-vec2(-36.,52.))/vec2(95.,88.)));
        base*=mix(vec3(1.),vec3(1.11,1.04,.92),max(area,village)*(1.-cliff));
        wet=smoothstep(.02,.86,dampness*(.84+.24*sweep+.26*grain));
        float cover=max(1.-cliff,lawn)*(1.-trail)*(1.-wet);
        vec3 litter=mix(vec3(.22,.46,.36),vec3(.55,.54,.31),stroke*.58+grain*.31);
        base=mix(base,litter,cover*min(1.,canopy.x*.71+m.g*.61));
        m.r*=1.-(.16*canopy.x+.19*canopy.y);
        m.r*=sunshine(p+N*.17)*(1.-shade(p));
      #endif
      float beach=(1.-smoothstep(.27,1.25,p.y+.8*(grain-.45)))*(1.-steep);
      base=mix(base,gravel,beach);
      vec3 tread=mix(vec3(.66,.495,.33),vec3(.875,.743,.49),.53*worn+.25*sweep+.14*stroke);
      tread=mix(tread,vec3(.68,.64,.59),smoothstep(75.,144.,p.y)*.74);
      base=mix(base,tread,trail);
      base=mix(base,mix(gravel*.81,rock,steep),wet);
      float detail=1.-smoothstep(7.,28.,distance(p,cameraPosition));
      float chips=pebbles(q*.36+.09*brush,trail*(1.-worn)*.32+.05*trail);
      base=mix(base,mix(vec3(.61,.46,.32),vec3(.96,.85,.66),sweep),chips*detail);
      vec3 lit=base*daylight(N,m.r)*(1.-m.g*.15)*cloudLight(q);
      lit+=vec3(.04,.05,.09)*(1.-m.r);
      #ifdef PLAYER
        float nearView=1.-smoothstep(17.,25.,distance(cameraPosition.xz,q));
        if(nearView>0.) lit*=1.-nearView*textureLod(contactMap,(q-contactUV.xy)*contactUV.z,0.).r;
      #endif
      lit=lit/(1.+max(vec3(0.),lit-.88)*.59);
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
      vec2 uvSky=vec2(az+.61+.00034*clockTime,y*.72);
      vec2 wisps=texture2D(waveMap,uvSky*vec2(22.,4.)+.001*clockTime).rg-.5;
      vec2 bank=texture2D(skyMap,uvSky+wisps*vec2(.0012,.004)).rg;
      float cover=smoothstep(.22,.79,bank.r);
      vec3 skyBlue=mix(vec3(.55,.845,1.),vec3(.088,.446,.904),smoothstep(.0,.72,y));
      vec3 silver=mix(vec3(.62,.78,.97),vec3(1.,.99,.96),smoothstep(.30,.85,bank.g));
      vec3 photo=mix(skyBlue,silver,cover);
      vec3 night=mix(vec3(.105,.17,.295),vec3(.012,.026,.084),smoothstep(0.,1.,y));
      night+=silver*.105*cover+stars(d)*smoothstep(.02,.25,y)*.92*(1.-cover);
      float moon=length(d+sun);
      night+=vec3(.76,.875,1.)*(1.-smoothstep(.022,.024,moon)+.24*exp(-moon*12.));
      vec3 c=mix(night,photo,day);
      float halo=max(0.,dot(d,sun));
      vec3 sunset=mix(vec3(1.,.48,.23),vec3(.26,.247,.45),smoothstep(0.,.61,y));
      c=mix(c,sunset*(.56+.57*photo),dusk*(.68+.28*halo));
      c+=vec3(1.,.79,.49)*(.21*pow(halo,20.)+.52*pow(halo,490.)+pow(halo,8000.))*day;
      vec3 clouds=mix(vec3(.33,.45,.65),vec3(.71,.79,.88),.32+.48*bank.g)*lightTint;
      c=mix(c,clouds,cloud);
      vec3 highlights=max(c-.79,vec3(0.));
      vec3 rolled=min(c,vec3(.79))+.225*(1.-exp(-highlights/.225));
      c=mix(rolled,min(c,vec3(1.)),.84*lowSun);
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
