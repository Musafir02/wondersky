import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { common, height, shader, uniforms } from '../src/world.js'
import { gorgeX, gorgeZ, lip, streamCenter } from './gorge-terrain.js'

function cascades(group, random) {
  const positions = [], uvs = [], streams = [], indices = []
  const channels = [
    [-7.1, 3.5, 2.4, .68, -.96],
    [-4.6, 1.2, 2.05, .41, -.4],
    [-.65, 7.3, 3.3, .92, -.56],
    [3.05, 1.7, 2.15, .46, .27],
    [5.9, 4.45, 2.86, .8, .82],
    [8.6, .86, 2.72, .48, .64],
    [-6.3, 1.55, 3.64, .68, -.98],
    [-2.3, 3.4, 4.05, .74, -.32],
    [.87, 3.2, 3.69, .77, .46],
    [5.5, 1.6, 3.62, .64, .92],
  ]
  for (const [center, width, speed, density, drift] of channels) {
    const first = positions.length / 3
    const seed = random() * 27
    const cols = Math.ceil(width * 7)
    for (let j = 0; j <= 56; j++) {
      const t = j / 56
      const fall = Math.sqrt((lip + 1) / 4.905) * t
      for (let i = 0; i <= cols; i++) {
        const u = i / cols
        const across = (u - .5) * width
        const fold = Math.sin(across * 2.3 + seed) + .45 * Math.sin(across * 6.1 + seed)
        const x = center + across * (1 - .13 * Math.sin(t * Math.PI) + .58 * t * t) + drift * fall
        const flow = speed + .19 * fold + .05 * Math.sin(across * 9.7)
        positions.push(x, lip - 4.905 * fall * fall, -1.13 + flow * fall)
        uvs.push(u, fall)
        streams.push(seed, density, width)
        if (i === cols || j === 56) continue
        const k = first + j * (cols + 1) + i
        indices.push(k, k + cols + 1, k + 1, k + 1, k + cols + 1, k + cols + 2)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('stream', new T.Float32BufferAttribute(streams, 3))
  geometry.setIndex(indices)
  const material = shader(`
    attribute vec3 stream;
    varying vec3 p,flow;
    varying vec2 st;
    uniform sampler2D flowMap;
    void main(){
      flow=stream;
      st=uv;
      vec3 v=position;
      float t=uv.y;
      vec2 q=vec2(v.x*.021+stream.x,(t-clockTime)*.16);
      vec2 eddy=vec2(texture2D(flowMap,q).r,texture2D(flowMap,q.yx+.35).r)-.5;
      v.xz+=eddy*t*vec2(.25,.32);
      p=(modelMatrix*vec4(v,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, `
    varying vec3 p,flow;
    varying vec2 st;
    uniform sampler2D flowMap;
    float noiseAt(vec2 uv){return texture2D(flowMap,uv).r;}
    void main(){
      if(mirrorPass>.5 && p.y<0.) discard;
      float x=st.x*flow.z+flow.x;
      float t=st.y-clockTime;
      float spray=smoothstep(.6,3.24,st.y);
      float crest=1.-smoothstep(.06,.95,st.y);
      float gust=noiseAt(vec2(x*.056,t*.32))-.5;
      vec2 q=vec2(x+.22*gust+spray*.85*gust,t);
      float plume=noiseAt(q*vec2(.071,.27));
      float veil=noiseAt(q*vec2(.25,.63)+.14*plume);
      float strand=noiseAt(q*vec2(.92,.54)+.032*veil);
      float fleck=noiseAt(q*vec2(1.23,5.5)+.08*gust);
      float drops=noiseAt(q*vec2(3.25,12.7)+.11*fleck);
      float edge=min(st.x,1.-st.x)*flow.z;
      float breakup=.3*plume+.25*veil+.18*strand+.16*fleck+.11*drops;
      float mask=smoothstep(0.,.21,edge)*smoothstep(-.19,.72,edge+(.7+spray)*gust+.38*(veil-.5));
      float opacity=smoothstep(.21,.59,breakup+gust*.23+.085*crest+.19*(fleck-.5));
      float misting=smoothstep(1.2,3.1,st.y+.39*gust);
      float alpha=mask*flow.y*opacity*(1.-.78*misting);
      alpha*=mix(.4,1.18,smoothstep(.16,.72,.53*drops+.47*fleck));
      vec3 N=normalize(cross(dFdx(p),dFdy(p)));
      float beam=.83+.13*max(0.,dot(N,lightDirection()));
      float white=smoothstep(.2,.73,breakup+.22*gust+.06*spray-.14*crest);
      vec3 c=mix(vec3(.23,.46,.5),vec3(1.,1.,1.),white);
      c=mix(c,vec3(.83,.91,.96),.44*spray);
      c*=beam+.13*strand+.17*fleck+.14*(drops-.5);
      gl_FragColor=vec4(air(c,p),alpha);
    }`, { transparent: true, side: T.DoubleSide, depthWrite: false, forceSinglePass: true })
  const mesh = new T.Mesh(geometry, material)
  mesh.renderOrder = 12
  group.add(mesh)
}

function headwater(group, stones) {
  const geometry = new T.PlaneGeometry(30, 46, 60, 92)
  const pos = geometry.attributes.position
  const depth = [], flow = [], turbulence = []
  for (let i = 0; i < pos.count; i++) {
    const z = -pos.getY(i) - 24
    const x = pos.getX(i) + streamCenter(z)
    pos.setX(i, x)
    depth.push(lip - height(gorgeX + x, gorgeZ + z))
    flow.push(streamCenter(z))
    let churn = 0
    for (const [cx, cz, radius] of stones) {
      const along = (z - cz) / radius
      const across = Math.abs(x - cx) / radius
      const wake = Math.hypot(across, (along - .65) * .59)
      churn = Math.max(churn, 1 - T.MathUtils.smoothstep(wake, .65, 1.95))
    }
    turbulence.push(churn)
  }
  geometry.setAttribute('depth', new T.Float32BufferAttribute(depth, 1))
  geometry.setAttribute('center', new T.Float32BufferAttribute(flow, 1))
  geometry.setAttribute('turbulence', new T.Float32BufferAttribute(turbulence, 1))
  const river = new Reflector(geometry, {
    textureWidth: 512, textureHeight: 320, multisample: 0,
    shader: {
      uniforms: Reflector.ReflectorShader.uniforms,
      vertexShader: common + `
        uniform mat4 textureMatrix;
        attribute float depth,center,turbulence;
        varying vec4 mirror;
        varying vec3 p;
        varying vec3 stream;
        void main(){
          vec3 v=position;
          stream=vec3(depth,center,turbulence);
          vec2 q=vec2(v.x,-v.y);
          float riffle=sin(q.y*3.7-clockTime*6.2+sin(q.x*1.8))+.53*cos(q.x*3.3+q.y*2.5-clockTime*5.);
          v.z=(.034+.09*turbulence)*riffle*smoothstep(0.,.35,depth);
          mirror=textureMatrix*vec4(v,1.);
          p=(modelMatrix*vec4(v,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader: common + `
        uniform sampler2D tDiffuse,flowMap;
        varying vec4 mirror;
        varying vec3 p;
        varying vec3 stream;
        void main(){
          vec2 q=p.xz-vec2(${gorgeX}.0,${gorgeZ}.0);
          float depth=max(0.,stream.x);
          float crest=smoothstep(-6.,-1.,q.y);
          vec2 advect=vec2(q.x-stream.y,q.y-1.86*clockTime);
          vec2 a=texture2D(waveMap,advect*.072).xy-.5;
          vec2 b=texture2D(waveMap,q.yx*.14-vec2(.21,.034)*clockTime+.045*a).yx-.5;
          float drift=texture2D(flowMap,advect*vec2(.097,.046)+.04*b).r;
          vec2 slope=(a+.68*b)*(.18+crest*.17+.22*stream.z)+vec2(.035,.16)*(drift-.5);
          vec3 n=normalize(vec3(slope.x,1.,slope.y));
          vec3 view=normalize(cameraPosition-p);
          float fresnel=.07+.9*pow(1.-max(0.,dot(n,view)),4.);
          vec2 uv=mirror.xy/mirror.w+slope*.09;
          vec3 reflected=texture2D(tDiffuse,clamp(uv,.002,.998)).rgb;
          float sparkle=pow(max(0.,dot(reflect(-view,n),lightDirection())),470.)*(1.-skyState.z);
          vec3 gravel=texture2D(sandMap,q*.24+slope*.13).rgb;
          vec3 shallow=gravel*vec3(.62,.81,.82);
          vec3 body=mix(shallow,vec3(.05,.27,.29),smoothstep(.02,1.05,depth));
          vec3 color=mix(body*lightTint,reflected,fresnel)+sparkle*lightTint;
          float ripples=texture2D(flowMap,advect*.32+.12*a).r;
          float shore=1.-smoothstep(.04,.34,depth);
          float foam=smoothstep(.64,.92,.52*ripples+.48*drift+.28*crest+.17*shore+.19*a.y+.32*stream.z);
          color=mix(color,vec3(.83,.91,.92)*lightTint,foam*.85);
          gl_FragColor=vec4(mix(color,hazeColor,fogAmount(distance(cameraPosition,p),p.y)),.42+.58*smoothstep(0.,.4,depth));
        }`
    }
  })
  Object.assign(river.material.uniforms, uniforms)
  river.material.transparent = true
  river.rotation.x = -Math.PI / 2
  river.position.set(0, lip, -24)
  river.layers.set(1)
  river.renderOrder = 11
  group.add(river)
}

function sprayClouds(group, random) {
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  const starts = []
  for (let i = 0; i < 820; i++) {
    const channel = i % 3
    const x = [-6.5, -.65, 5.9][channel] + (random() - .5) * [3, 7.5, 4][channel]
    starts.push(x, random(), random(), random())
  }
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(starts), 4))
  geometry.instanceCount = starts.length / 4
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, lip / 2, 6), 36)
  const material = shader(`
    attribute vec4 seed;
    varying vec2 st;
    varying float opacity;
    varying vec3 p;
    void main(){
      float t=fract(clockTime*.307+seed.y);
      float spread=seed.z-.5;
      float x=seed.x*(1.+.37*t*t)+spread*t*6.;
      float z=-1.+(2.6+1.92*seed.w)*3.25*t;
      vec3 center=vec3(x,${lip}.0-53.*t*t,z);
      p=(modelMatrix*vec4(center,1.)).xyz;
      vec4 eye=viewMatrix*vec4(p,1.);
      vec2 scale=vec2(.31+2.9*t*t,1.2+4.5*t)*(.82+seed.z*.8);
      eye.xy+=position.xy*scale;
      st=uv;
      opacity=(.17+.23*seed.w)*smoothstep(.09,.51,t)*smoothstep(.45,4.,-eye.z);
      gl_Position=projectionMatrix*eye;
    }`, `
    varying vec2 st;
    varying float opacity;
    varying vec3 p;
    uniform sampler2D flowMap;
    void main(){
      vec2 uv=st*.61+p.xz*.067;
      float coarse=texture2D(flowMap,uv).r;
      float dust=texture2D(flowMap,uv*3.4).r;
      float fade=1.-smoothstep(.07,.49,length(st-.5));
      float grain=texture2D(flowMap,uv*11.).r;
      float alpha=opacity*fade*smoothstep(.22,.71,.58*coarse+.26*dust+.16*grain);
      gl_FragColor=vec4(air(vec3(.89,.95,1.),p),alpha);
    }`, { transparent: true, depthWrite: false })
  const clouds = new T.Mesh(geometry, material)
  clouds.renderOrder = 13
  group.add(clouds)
}

function mist(group, random) {
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  const starts = []
  for (let i = 0; i < 115; i++) starts.push(24 * random() - 12, random(), random(), random())
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(starts), 4))
  geometry.instanceCount = starts.length / 4
  const material = shader(`
    attribute vec4 seed;
    varying vec2 st;
    varying float opacity;
    varying vec3 p;
    void main(){
      float age=fract(clockTime*(.19+.15*seed.y)+seed.z);
      vec3 center=vec3(seed.x*(1.+age*.65),age*(3.+seed.y*10.),7.+seed.w*6.+age*5.);
      p=(modelMatrix*vec4(center,1.)).xyz;
      vec4 eye=viewMatrix*vec4(p,1.);
      eye.xy+=position.xy*(3.+age*11.+seed.w*4.);
      st=uv;
      opacity=.137*sin(age*3.14159)*smoothstep(.7,6.,-eye.z);
      gl_Position=projectionMatrix*eye;
    }`, `
    varying vec2 st;
    varying float opacity;
    varying vec3 p;
    uniform sampler2D flowMap;
    void main(){
      float fade=1.-smoothstep(.04,.5,length(st-.5));
      float vapor=texture2D(flowMap,st*.65+p.xy*.031+vec2(.01,-.064)*clockTime).r;
      gl_FragColor=vec4(air(vec3(.87,.94,.98),p),opacity*fade*(.32+vapor));
    }`, { transparent: true, depthWrite: false })
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 5, 10), 27)
  const spray = new T.Mesh(geometry, material)
  spray.renderOrder = 13
  group.add(spray)
}

export function waterfall(group, random, stones) {
  headwater(group, stones)
  cascades(group, random)
  sprayClouds(group, random)
  mist(group, random)
}
