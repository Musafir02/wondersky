import { waterGrid } from './water-grid.js'
import { quality, tier } from '../game/quality.js'
import * as T from 'three'
import { scene, camera, shader, uniforms, heightField } from './world.js'
import { lake as basin, waterLevel } from '../game/alpine.js'
import { gorgeX, gorgeZ } from '../game/gorge-terrain.js'
import { lerp, mulberry32 } from './core.js'

function flowTexture() {
  const size = 256
  const random = mulberry32(716)
  const pixels = new Float32Array(size * size)
  for (let cells = 8; cells <= size; cells *= 2) {
    const lattice = Float32Array.from({ length: cells * cells }, () => random() - .5)
    const sample = (x, y) => lattice[(y % cells) * cells + x % cells]
    const weight = .7 * (8 / cells) ** .68
    for (let y = 0; y < size; y++) {
      const row = y * cells / size
      const j = Math.floor(row), v = T.MathUtils.smoothstep(row - j, 0, 1)
      for (let x = 0; x < size; x++) {
        const col = x * cells / size
        const i = Math.floor(col), u = T.MathUtils.smoothstep(col - i, 0, 1)
        const a = lerp(sample(i, j), sample(i + 1, j), u)
        const b = lerp(sample(i, j + 1), sample(i + 1, j + 1), u)
        pixels[y * size + x] += weight * lerp(a, b, v)
      }
    }
  }
  const data = Uint8ClampedArray.from(pixels, n => (n + .5) * 255)
  const map = new T.DataTexture(new Uint8Array(data.buffer), size, size, T.RedFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

export function water(renderer, game = false) {
  uniforms.flowMap = { value: flowTexture() }
  if (game) uniforms.wake = { value: new T.Vector4() }
  const mirror = new T.WebGLRenderTarget(game ? tier(16, 16, 384, 640) : 1024, game ? tier(9, 9, 216, 360) : 576)
  uniforms.reflection = { value: mirror.texture }
  // Keep reflected landmarks anchored to their world positions when reusing
  // a cached frame during small camera movements.
  uniforms.reflectionView = { value: new T.Matrix4() }
  const depths = new Uint8Array(heightField.length)
  for (let i = 0; i < depths.length; i++) {
    const level = waterLevel(i % 2049 - 1024, Math.floor(i / 2049) - 1024)
    depths[i] = Math.min(255, Math.max(0, 25 + (level * 64 - heightField[i]) * .54))
  }
  const bed = new T.DataTexture(depths, 2049, 2049, T.RedFormat)
  bed.minFilter = bed.magFilter = T.LinearFilter
  bed.needsUpdate = true
  uniforms.bed = { value: bed }
  const material = shader(
    `
    varying vec3 p;
    varying vec4 screen;
    uniform mat4 reflectionView;
    void main(){
      p=position;
      float sea=smoothstep(201.,329.,p.z);
      p.y+=sea*(.14*sin(p.z*.93+clockTime*1.54+sin(p.x*.39))+
          .077*sin(dot(p.xz,vec2(.44,.68))+clockTime*1.85));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      screen=${game && quality === 2 ? 'reflectionView*vec4(p,1.)' : 'gl_Position'};
    }`,
    `
    varying vec3 p;
    varying vec4 screen;
    uniform sampler2D reflection,bed,flowMap;
    #ifdef HIKER
      uniform vec4 wake;
    #endif
    void main(){
      vec2 q=p.xz;
      float dist=distance(cameraPosition,p);
      float ripple=1.-smoothstep(35.,125.,dist);
      float waveDetail=1.-smoothstep(100.,350.,dist);
      float sea=smoothstep(180.,308.,p.z);
      float depth=max(0.,texture2D(bed,.5+q/2049.).r-.098+(p.y>100.?0.:p.y*.135));
      vec2 flow=vec2(-.004,.027)*clockTime;
      vec2 a=waveDetail*(texture2D(waveMap,q*.083-flow).xy-.5);
      vec2 b=ripple*(texture2D(waveMap,q.yx*.167+flow*.72).yx-.5);
      vec3 swell=texture2D(waveMap,q*.018+flow*.34).rgb-.5;
      vec2 broad=texture2D(waveMap,q.yx*.012-flow*.42).yx-.5;
      vec2 slope=(a+b*.56+swell.xy*.86+broad*.9)*(.052+.123*sea);
      slope.y+=sea*.064*cos(q.y*.93+clockTime*1.54+sin(q.x*.39));
      #ifdef HIKER
        vec2 impact=q-vec2(${gorgeX}.0,${gorgeZ + 10}.0);
        vec2 radial=impact-vec2(clamp(impact.x,-6.,6.),0.);
        float pool=length(radial);
        vec2 current=radial/max(.1,pool);
        float agitation=1.-smoothstep(3.,26.,pool);
        float pulse=pool+1.2*swell.y+.52*a.x-clockTime*2.45;
        slope+=agitation*(current*(.041*sin(pulse*3.2)+.023*cos(pulse*5.6))+.27*a+.13*b);
        float rings=0.;
        vec2 delta=q-wake.xy;
        if(dot(delta,delta)<16.){
          float pace=length(wake.zw);
          float r=length(delta+wake.zw*.46);
          float edge=r+.066*(a.x+b.y);
          float wave=sin((edge+.07*swell.x+.045*a.y)*16.-clockTime*6.);
          float falloff=(1.-smoothstep(.36,1.5+pace,edge));
          rings=smoothstep(.59,1.,wave)*falloff*(.15+.42*pace);
          slope+=wave*normalize(delta+wake.zw*.46+.0001)*falloff*(.06+.13*pace);
        }
      #endif
      vec3 N=normalize(vec3(slope.x,1.,slope.y));
      vec3 V=normalize(cameraPosition-p);
      float fres=pow(1.-clamp(dot(N,V),0.,1.),3.8);
      vec2 st=screen.xy/screen.w*vec2(.5,-.5)+.5;
      vec2 offset=slope*vec2(.28,.39)*smoothstep(0.,.083,depth);
      vec3 refl=${game && quality < 2
        ? 'mix(vec3(.16,.32,.38),vec3(.52,.68,.79),clamp(fres+swell.z*.16,0.,1.))*lightTint'
        : 'texture2D(reflection,clamp(st+offset,.002,.998)).rgb'};
      refl=max(refl,vec3(.065,.145,.17)*lightTint);
      refl=mix(refl,(vec3(.44,.61,.71)+swell.z*.24)*lightTint,sea*.31);
      float glint=pow(max(0.,dot(reflect(-V,N),lightDirection())),1170.)*(1.-skyState.z);
      vec3 body=mix(vec3(.29,.90,.81),vec3(.045,.39,.67),smoothstep(.05,.64,depth));
      float lagoon=1.-smoothstep(.86,1.3,length((q-vec2(310.,257.))/vec2(140.,89.)));
      body=mix(body,mix(vec3(.45,.96,.82),vec3(.045,.57,.78),smoothstep(.08,.73,depth)),lagoon);
      fres*=1.-.25*lagoon;
      if(p.y>100.){
        body=mix(vec3(.51,.97,.96),vec3(.08,.44,.78),smoothstep(.07,.9,depth));
        fres*=.47;
      }
      body*=.89+.13*land(q).r+.14*swell.z;
      float shimmer=texture2D(flowMap,q*vec2(.061,.29)+flow*.87+.061*a).r;
      float caustic=ripple*(1.-smoothstep(.009,.03,abs(shimmer-.48)));
      body+=vec3(.14,.11,.065)*caustic*(1.-smoothstep(.03,.35,depth));
      vec3 result=mix(body*lightTint,refl,.13+.62*fres)+glint*lightTint*vec3(1.,.93,.68);
      float line=depth+.12*swell.z+.06*a.x+.03*sin(clockTime*1.75+p.x*.4);
      float foam=1.-smoothstep(.012,.057,line);
      foam+=waveDetail*.38*(1.-smoothstep(.006,.022,abs(line-.093)))*smoothstep(.29,.63,shimmer);
      float gleam=waveDetail*smoothstep(.72,.80,shimmer)*smoothstep(.06,.33,depth);
      result+=vec3(.63,.94,1.)*gleam*skyState.x*(1.-skyState.z);
      foam+=.64*sea*smoothstep(.51,.78,a.x+b.y+swell.x)*(1.-smoothstep(.02,.59,depth));
      #ifdef HIKER
        foam+=rings;
        if(distance(q,wake.xy)<4.) {
          float beam=smoothstep(.04,.35,abs(sun.y))*(1.-skyState.z);
          result*=1.-shade(p)*beam*.32;
        }
      #endif
      foam=clamp(foam,0.,1.);
      result=mix(result,vec3(.91,1.,1.)*lightTint,foam*(.62+.33*sea));
      #ifdef HIKER
        result=mix(result,vec3(.78,.88,.92)*lightTint,rings*.25);
        if((abs(p.x-23.)<45. && abs(p.z-56.)<18.) || (p.x>173. && p.x<465. && p.z>30. && p.z<325.))
          result*=mix(vec3(.66,.75,.82),vec3(1.),sunshine(p));
        if(pool<32.){
          vec2 eddy=impact*.078+swell.xy*.098+vec2(.024,-.073)*clockTime;
          float churn=texture2D(flowMap,eddy).r;
          float bubbles=texture2D(flowMap,impact*.32+vec2(.015,-.31)*clockTime+.22*b+.19*churn).r;
          float fringe=texture2D(flowMap,impact*.81+.29*a+.09*churn-clockTime*.114).r;
          float edge=pool+5.8*(churn-.5)+1.45*b.y+1.1*sin(.48*impact.x);
          float wash=1.-smoothstep(.6,15.,edge);
          float lace=smoothstep(.47,.75,.6*bubbles+.38*churn+.2*fringe+.03*sin(3.2*pulse));
          float froth=1.-smoothstep(.25,5.8,edge);
          float foamCover=max(froth*(.51+.49*fringe),wash*(.09+.88*lace));
          vec3 clear=mix(vec3(.06,.53,.72),vec3(.09,.81,.83),agitation);
          result=mix(result,clear*lightTint,(1.-smoothstep(12.,32.,pool))*.48);
          result=mix(result,vec3(.86,.96,.98)*lightTint*(.84+.24*churn),foamCover);
        }
      #endif
      result=mix(result,hazeColor,max(fogAmount(dist,p.y),smoothstep(160.,2100.,dist)));
      gl_FragColor=vec4(result,mix(.55,1.,smoothstep(0.,.117,depth)));
    }`,
    { transparent: true, defines: game ? { HIKER: 1 } : {} },
  )
  const res = game ? 128 : 512
  const lake = new T.Mesh(new T.PlaneGeometry(8200, 8200, res, res).rotateX(-Math.PI / 2), material)
  const points = lake.geometry.attributes.position
  for (let i = 0; i < points.count; i++) {
    const stretch = (t) => 280 * t + 3820 * Math.pow(t, 13)
    points.setXYZ(i, stretch(points.getX(i) / 4100), 0, 241 + stretch(points.getZ(i) / 4100))
  }
  if (game) {
    const select = waterGrid(lake.geometry, res, tier(64, 100, 170, 260))
    const previous = scene.onBeforeRender
    scene.onBeforeRender = function (renderer, world, view, target) {
      previous.call(this, renderer, world, view, target)
      if (view !== camera) return
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse))
      lake.visible = select(frustum, view.position)
    }
  }
  scene.add(lake)
  if (game) lake.renderOrder = 10
  const sheet = new T.PlaneGeometry(244, 216).rotateX(-Math.PI / 2)
  sheet.translate(basin.x, basin.level, basin.z)
  const tarn = new T.Mesh(sheet, material)
  tarn.renderOrder = 10
  scene.add(tarn)
  // Ask WebGL whether any water samples passed the main depth test. Never
  // wait for a result. A new view or missing result defaults to drawing.
  const gl = renderer.getContext()
  const depthTests = []
  if (game && quality >= 2) for (const surface of [lake, tarn]) {
    const query = gl.createQuery()
    if (!query) continue
    const matrix = new T.Matrix4()
    const submitted = new T.Matrix4()
    let pending = false, active = false, visible = true
    surface.onBeforeRender = (_renderer, _scene, view) => {
      if (view !== camera || pending) return
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query)
      submitted.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)
      active = true
    }
    surface.onAfterRender = () => {
      if (!active) return
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE)
      pending = true
      active = false
    }
    depthTests.push((projection, frustum) => {
      if (pending && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        visible = !submitted.equals(projection) || gl.getQueryParameter(query, gl.QUERY_RESULT)
        pending = false
      }
      if (!matrix.equals(projection)) {
        visible = true
        matrix.copy(projection)
      }
      return visible && frustum.intersectsObject(surface)
    })
  }
  const reverse = camera.clone()
  const projection = new T.Matrix4()
  const frustum = new T.Frustum()
  return function reflect() {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection)
    let seen = false
    for (const test of depthTests) if (test(projection, frustum)) seen = true
    if (depthTests.length === 2 && !seen) return false
    uniforms.reflectionView.value.copy(projection)
    reverse.copy(camera)
    const alpine = camera.position.x > 380 && camera.position.z < -390
    reverse.userData.reflectionFloor = alpine ? basin.level : 0
    reverse.position.y = reverse.userData.reflectionFloor * 2 - camera.position.y
    reverse.rotation.x *= -1
    reverse.layers.disable(1)
    uniforms.mirrorPass.value = 1
    lake.visible = tarn.visible = false
    renderer.setRenderTarget(mirror)
    renderer.render(scene, reverse)
    renderer.setRenderTarget(null)
    lake.visible = tarn.visible = true
    uniforms.mirrorPass.value = 0
  }
}
