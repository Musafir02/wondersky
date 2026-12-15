import * as T from 'three'
import { gradePaths, north } from '../game/east-paths.js'
import { sculptBlackpine } from '../game/blackpine.js'
import { sculptAlpine, lake } from '../game/alpine.js'
import { clamp, lerp } from './core.js'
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
  skyMap: 'sky.jpg',
  rockMap: 'rock_face_03.jpg',
  grassMap: 'rocky_terrain_02.jpg',
  soilMap: 'forest_ground_04.jpg',
  sandMap: 'gravelly_sand.jpg',
  cragMap: 'aerial_rocks_02.jpg',
  waveMap: 'ripples.png',
  barkMap: 'bark_willow.jpg',
  barkNormal: 'bark_willow_normal.jpg',
  soilNormal: 'forest_ground_04_normal.jpg',
  gravelNormal: 'gravelly_sand_normal.jpg',
  rockNormal: 'rock_face_03_normal.jpg',
  firMap: 'fir.png',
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
      if (!['firMap', 'lightMapData'].includes(key)) map.wrapS = T.RepeatWrapping
      if (!['firMap', 'lightMapData', 'skyMap'].includes(key)) map.wrapT = T.RepeatWrapping
      map.anisotropy = ['soilMap', 'sandMap', 'barkMap', 'rockMap'].includes(key) ? 4 : 2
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
export const regionalLight = `
// Hardware depth comparisons interpolate four neighbouring texels per tap.
float filteredLight(highp sampler2DShadow depths, vec3 q, float radius){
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
uniform sampler2D lightMapData,skyMap,rockMap,grassMap,soilMap,sandMap,cragMap,waveMap,barkMap,firMap;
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
  float density=.00122*(1.+.82*glow)*(.72+.61*exp(-max(0.,p.y)*.011));
  density+=.00046*ridge*skyState.x+valley*lowSun*(.00124+.00152*glow);
  vec3 haze=mix(hazeColor,vec3(1.,.854,.675)*lightTint,glow*skyState.x*(1.-skyState.z));
  float transmission=exp(-density*max(0.,dist-12.));
  float fog=fogAmount(dist,p.y);
  return vec4(mix(haze*(1.-transmission),hazeColor,fog),transmission*(1.-fog));
}
vec3 air(vec3 col,vec3 p){
  vec4 atmosphere=atmosphereAt(p);
  return col*lightTint*atmosphere.w+atmosphere.rgb;
}
vec3 daylight(vec3 n,float s){
  float cosine=max(0.,dot(n,lightDirection()));
  float beam=mix(cosine,sqrt(cosine),.61)*s*smoothstep(0.,.13,abs(sun.y));
  vec3 skyFill=mix(vec3(.42,.51,.62),vec3(.36,.445,.575),lowSun);
  vec3 fill=mix(vec3(.24,.215,.189),skyFill,smoothstep(-.9,.64,n.y));
  vec3 key=mix(vec3(1.09,.98,.84),vec3(1.28,1.01,.681),lowSun);
  vec3 clear=fill+key*beam;
  return mix(clear,vec3(.68,.74,.81)*(.7+.3*n.y),skyState.z*.85);
}
`
const playerShadow = `
    #if defined(PLAYER) || defined(HIKER) || defined(GAME)
      uniform mat4 hikerLight;
      uniform highp sampler2DShadow hikerDepth;
      float shade(vec3 point){
        vec3 q=(hikerLight*vec4(point,1.)).xyz*.5+.5;
        if(any(greaterThan(abs(q-.5),vec3(.49)))) return 0.;
        q.z-=.001;
        return 1.-filteredLight(hikerDepth,q,1.12);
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
// Relief is in metres. Project its screen derivatives onto the surface so
// rock faces and horizontal paths share a world-space normal without tangents.
export const stoneSurface = `
uniform sampler2D rockNormal;
vec3 stoneColor(vec3 uv,vec3 w){
  return texture2D(rockMap,uv.zy).rgb*w.x+texture2D(rockMap,uv.xz).rgb*w.y+texture2D(rockMap,uv.xy).rgb*w.z;
}
vec3 stoneSlope(vec3 uv,vec3 w,vec3 dx,vec3 dy){
  vec2 a=textureGrad(rockNormal,uv.zy,dx.zy,dy.zy).rg*2.-1.;
  vec2 b=textureGrad(rockNormal,uv.xz,dx.xz,dy.xz).rg*2.-1.;
  vec2 c=textureGrad(rockNormal,uv.xy,dx.xy,dy.xy).rg*2.-1.;
  return vec3(0.,a.yx)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c,0.)*w.z;
}
vec3 stoneSlope(vec3 uv,vec3 w){
  return stoneSlope(uv,w,dFdx(uv),dFdy(uv));
}
vec3 perturb(vec3 n,vec3 slope){
  return normalize(n+slope-n*dot(n,slope));
}
`
export const groundLighting = stoneSurface + `
vec3 shadeGround(vec3 color, vec3 point, vec3 normal, float relief, float roughness, float exposure, float detail){
  vec3 across=cross(dFdy(point),normal);
  vec3 along=cross(normal,dFdx(point));
  float areaScale=dot(dFdx(point),across);
  vec3 gradient=across*dFdx(relief)+along*dFdy(relief);
  if(detail<=0.) return color*daylight(normal,exposure);
  gradient*=sign(areaScale)/max(abs(areaScale),1.0e-9);
  vec3 bumped=normalize(normal-detail*gradient/max(1.,length(gradient)*1.8));

  vec3 light=lightDirection();
  vec3 view=normalize(cameraPosition-point);
  vec3 halfVector=normalize(light+view);
  float gloss=1.-roughness;
  float highlight=pow(max(dot(bumped,halfVector),0.),mix(8.,128.,gloss*gloss));
  float direct=exposure*max(dot(bumped,light),0.)*smoothstep(0.,.13,sun.y)*(1.-skyState.z);
  return color*daylight(bumped,exposure)+vec3(1.,.91,.78)*highlight*gloss*gloss*direct*detail*.56;
}
`
export const meadowColor = `
uniform sampler2D fieldGrain;
vec3 meadowTint(vec2 q,float warmth){
  float dry=textureLod(fieldGrain,(q*.052+.5)/256.,0.).r;
  float variation=textureLod(fieldGrain,(q*.31+.5)/256.,0.).r;
  float straw=smoothstep(.48,.94,dry*.68+variation*.24+warmth*.08);
  vec3 leaf=mix(vec3(.211,.354,.168),vec3(.366,.468,.202),variation);
  return mix(leaf,vec3(.49,.45,.243),straw);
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
    uniform sampler2D gravelNormal,soilNormal;
    ${meadowColor}
    #ifdef PLAYER
      varying float dampness;
      varying vec2 canopy;
      uniform sampler2D contactMap;
      uniform vec3 contactUV;
    #endif
    ${groundLighting}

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
      vec3 grass=texture2D(grassMap,q*.19).rgb;
      vec3 earth=texture2D(soilMap,q*.29).rgb;
      float grain=texture2D(cragMap,q*.053).g;
      vec3 weights=pow(abs(N),vec3(4.));
      weights/=dot(weights,vec3(1.));
      vec2 rockUV=vec2(p.x+p.z*.7,p.y+p.z*.6);
      vec3 stone=stoneColor(p*.117,weights);
      float lichen=dot(weights,vec3(texture2D(cragMap,p.yz*.031).r,
        texture2D(cragMap,p.xz*.031).r,texture2D(cragMap,p.xy*.031).r));
      float fissure=texture2D(cragMap,vec2(p.x+.41*p.y,p.z-.38*p.y)*.049).r;
      float lum=(stone.r*.58+stone.g*.42)*(.61+lichen);
      vec3 rock=mix(vec3(.89,.88,.87)*lum,stone*.89,.35)*(.38+.62*grain+.68*fissure);
      float shelf=texture2D(cragMap,vec2(q.x*.036+q.y*.043,p.y*.19+fissure*.23)).g;
      rock*=.63+.81*shelf;
      float moss=smoothstep(.49,.78,lichen*.45+grain*.33+N.y*.35)*(1.-smoothstep(55.,109.,p.y));
      rock=mix(rock,rock*vec3(.79,.97,.55),moss);
      float snow=smoothstep(128.,192.,p.y+(N.y-.65)*101.+(grain-.42)*198.+26.*m.b);
      snow*=smoothstep(.15,.63,N.y+(lichen-.41)*1.12+(m.b-.46)*.47+(fissure-.4)*.32);
      vec3 alpine=mix(rock,vec3(1.08,1.15,1.21)*(.89+.18*lum),snow);
      float meadow=smoothstep(.17,.87,m.b+grain*.43);
      vec3 turf=grass*mix(vec3(1.27,1.22,.88),vec3(1.86,1.48,1.22),meadow);
      turf=mix(turf,earth*.79,smoothstep(.18,.83,m.g));
      float steep=smoothstep(.13,.42,1.-N.y+.17*(.48-grain));
      float cliff=max(steep,smoothstep(63.,124.,p.y+grain*49.));
      turf*=.76+grain*.41+m.b*.18;
      // Keep the land map and large-scale grain visible across the valley.
      vec3 base=mix(turf,alpine,cliff);
      vec3 gravel=texture2D(sandMap,q*.24).rgb*vec3(.99,1.13,1.28)*(.62+grain);
      float wet=0., trail=0., worn=0., lawn=0.;
      #ifdef PLAYER
        // Both route textures store the full footprint in alpha and wear in red.
        vec2 trailPos=q+.75*(earth.rg-.4)+.28*(grain-.45);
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
        base=mix(base,turf*vec3(1.12,1.32,.87),lawn);
        snow*=1.-lawn;
        float area=1.-smoothstep(.85,1.,length((q-vec2(-306.,-24.))/vec2(116.,96.)));
        float village=1.-smoothstep(.6,1.,length((q-vec2(-36.,52.))/vec2(95.,88.)));
        base*=mix(vec3(1.),vec3(.96,1.13,.89),max(area,village)*(1.-cliff));
        wet=smoothstep(.02,.86,dampness*(.74+.34*earth.g+.26*grain));
        float cover=max(1.-cliff,lawn)*(1.-trail)*(1.-wet);
        float viewRange=distance(cameraPosition,p);
        float fibre=texture2D(fieldGrain,q*vec2(.076,.047),-.65).r;
        float tips=textureLod(fieldGrain,q*.013,smoothstep(32.,165.,viewRange)*1.8).r;
        float rootShade=mix(.69,.94,smoothstep(4.,25.,viewRange));
        vec3 field=meadowTint(q,m.b)*rootShade*(.15+.47*grain+.74*fibre+.43*tips);
        base=mix(base,field,cover*(1.-.55*m.g)*.94);
        vec3 litter=earth*vec3(.93,.96,.89)*(.73+.63*grain);
        base=mix(base,litter,cover*min(1.,canopy.x*.86+m.g*.57));
        m.r*=1.-(.20*canopy.x+.27*canopy.y);
        base*=1.-.14*canopy.x;
        m.r*=sunshine(p+N*.17)*(1.-shade(p));
      #endif
      float beach=(1.-smoothstep(.27,1.25,p.y+.8*(grain-.45)))*(1.-steep);
      base=mix(base,gravel,beach);
      vec3 tread=mix(gravel*vec3(1.04,1.,.94),earth,.26+.37*smoothstep(.28,.67,grain));
      float highTrail=smoothstep(72.,108.,p.y);
      tread=mix(tread,mix(rock,vec3(.39,.31,.24),.62)*(.86+grain*.33),highTrail);
      vec3 shoulder=mix(gravel*vec3(1.16,.98,.84),rock,.18+.34*highTrail);
      base=mix(base,mix(shoulder,tread,worn),trail);

      float mud=wet*(1.-steep);
      base=mix(base,rock,wet*steep);
      vec3 silt=mix(earth*vec3(.82,.68,.55),gravel*.62,.28);
      base=mix(base,silt,mud)*mix(1.,.73,wet);
      snow*=1.-max(trail,wet);
      float edge=trail*(1.-worn);
      float exposedRock=max(steep,cliff*(1.-lawn))*(1.-max(trail,snow));
      float detail=(1.-smoothstep(11.,48.,distance(p,cameraPosition)))*(1.-mirrorPass);
      float resolved=1.-smoothstep(.018,.066,length(fwidth(q)));
      // Keep derivatives outside the distance branch for correct mip selection.
      vec2 dx=dFdx(q), dy=dFdy(q);
      vec2 rockDx=dFdx(rockUV), rockDy=dFdy(rockUV);
      float chips=0., stoneGrain=.46;
      vec3 grit=vec3(.5);
      if(detail>0.){
        if(resolved*(edge+mud)>0.){
          chips=resolved*pebbles(q+.07*earth.rg,edge*(.52+.47*grain)+.18*mud);
        }
        grit=textureGrad(sandMap,q*.81,dx*.81,dy*.81).rgb;
        stoneGrain=textureGrad(rockMap,rockUV*.54,rockDx*.54,rockDy*.54).g;
      }
      float loose=max(edge,.36*beach)*(1.-mud);
      base*=1.+detail*((grit.g-.5)*(.21*trail+.54*loose)+.47*(stoneGrain-.46)*exposedRock);
      base=mix(base,mix(vec3(.25,.22,.18),vec3(.63,.58,.49),grit.r),chips*detail);

      float depth=(1.-smoothstep(32.,115.,distance(p,cameraPosition)))*(1.-mirrorPass);
      vec3 stoneDx=dFdx(p)*.117, stoneDy=dFdy(p)*.117;
      if(depth>0.){
        vec2 gritSlope=textureGrad(gravelNormal,q*.24,dx*.24,dy*.24).rg*2.-1.;
        vec2 dirtSlope=textureGrad(soilNormal,q*.29,dx*.29,dy*.29).rg*2.-1.;
        vec2 pathSlope=mix(dirtSlope,gritSlope,max(trail,beach)*.76);
        vec3 slope=vec3(pathSlope.x,0.,pathSlope.y)*(.25+.78*trail+.39*beach+.48*m.g);
        if(exposedRock>.001) slope=mix(slope,stoneSlope(p*.117,weights,stoneDx,stoneDy)*1.18,exposedRock);
        N=perturb(N,slope*depth*(1.-snow)*(.96-.58*wet));
        float shadeRelief=clamp(.85+.24*N.y-.27*length(pathSlope),.64,1.06);
        base*=mix(1.,shadeRelief,depth*trail*(1.-m.r));
      }
      base*=1.+detail*(trail*.56+mud*.4+beach*.37)*(grit.g-.42);
      float relief=(stoneGrain-.46)*.015*exposedRock;
      relief+=(grit.g-.5)*(.003*trail+.009*loose)+.008*chips;
      relief+=(earth.g-.42)*.004*mud;
      float roughness=mix(.92,.71,exposedRock);
      roughness=mix(roughness,.88-.28*worn,trail);
      roughness=mix(roughness,.27,wet);
      roughness=clamp(roughness+.16*(grit.r-.5),.2,.98);
      vec3 lit=shadeGround(base,p,N,relief,roughness,m.r,detail)*(1.-m.g*.41);
      float skylight=(1.-m.r)*skyState.x*(1.-skyState.z*.7);
      lit+=base*vec3(.145,.154,.17)*skylight*max(trail,.25*m.g)*(1.-wet);
      lit=mix(lit,vec3(.93,.96,1.),snow*.22);
      #ifdef PLAYER
        float nearView=1.-smoothstep(17.,25.,distance(cameraPosition.xz,q));
        if(nearView>0.) lit*=1.-nearView*textureLod(contactMap,(q-contactUV.xy)*contactUV.z,0.).r;
      #endif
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
      // Lift the blue sky toward the horizon, retaining cloud texture in the highlights.
      vec3 skyBlue=mix(vec3(.87,.9,.935),vec3(.367,.629,.865),smoothstep(.02,.68,y));
      float cloudCover=smoothstep(.78,.97,photo.r);
      vec3 calibrated=mix(skyBlue,vec3(.96,.98,1.),cloudCover);
      photo=mix(photo,calibrated*(.84+.22*photo),.24+.27*lowSun);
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
