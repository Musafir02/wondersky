import * as T from 'three'
import { scene, camera, shader, uniforms, heightField } from './world.js'

export function water(renderer, game = false) {
  if (game) uniforms.wake = { value: new T.Vector4() }
  const mirror = new T.WebGLRenderTarget(game ? 640 : 1024, game ? 360 : 576)
  uniforms.reflection = { value: mirror.texture }
  const depths = new Uint8Array(heightField.length)
  for (let i = 0; i < depths.length; i++)
    depths[i] = Math.min(255, Math.max(0, 25 - heightField[i] * 0.54))
  const bed = new T.DataTexture(depths, 2049, 2049, T.RedFormat)
  bed.minFilter = bed.magFilter = T.LinearFilter
  bed.needsUpdate = true
  uniforms.bed = { value: bed }
  const material = shader(
    `
    varying vec3 p;
    varying vec4 screen;
    void main(){
      p=position;
      float sea=smoothstep(201.,329.,p.z);
      p.y=sea*(.14*sin(p.z*.93+clockTime*1.54+sin(p.x*.39))+
          .077*sin(dot(p.xz,vec2(.44,.68))+clockTime*1.85));
      screen=projectionMatrix*viewMatrix*vec4(p,1.);
      gl_Position=screen;
    }`,
    `
    varying vec3 p;
    varying vec4 screen;
    uniform sampler2D reflection,bed;
    #ifdef HIKER
      uniform vec4 wake;
    #endif
    void main(){
      vec2 q=p.xz;
      float sea=smoothstep(180.,308.,p.z);
      float depth=max(0.,texture2D(bed,.5+q/2049.).r-.098+p.y*.135);
      vec2 flow=vec2(-.004,.027)*clockTime;
      vec2 a=texture2D(waveMap,q*.083-flow).xy-.5;
      vec2 b=texture2D(waveMap,q.yx*.167+flow*.72).yx-.5;
      vec3 swell=texture2D(waveMap,q*.018+flow*.34).rgb-.5;
      vec2 broad=texture2D(waveMap,q.yx*.012-flow*.42).yx-.5;
      vec2 slope=(a+b*.56+swell.xy*.86+broad*.9)*(.077+.158*sea);
      slope.y+=sea*.064*cos(q.y*.93+clockTime*1.54+sin(q.x*.39));
      #ifdef HIKER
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
      vec3 refl=texture2D(reflection,clamp(st+offset,.002,.998)).rgb;
      refl=max(refl,vec3(.065,.145,.17)*lightTint);
      refl=mix(refl,(vec3(.44,.61,.71)+swell.z*.24)*lightTint,sea*.31);
      float glint=pow(max(0.,dot(reflect(-V,N),lightDirection())),1170.)*(1.-skyState.z);
      vec3 body=mix(vec3(.17,.38,.365),vec3(.047,.203,.26),smoothstep(.05,.64,depth));
      body*=.82+.22*land(q).r+.24*swell.z;
      vec3 result=mix(body*lightTint,refl,.22+.72*fres)+glint*lightTint*vec3(1.,.93,.68);
      float line=depth+.12*swell.z+.06*a.x+.03*sin(clockTime*1.75+p.x*.4);
      float foam=1.-smoothstep(.012,.108,line);
      foam+=.64*sea*smoothstep(.51,.78,a.x+b.y+swell.x)*smoothstep(.59,.02,depth);
      #ifdef HIKER
        foam+=rings;
        if(distance(q,wake.xy)<4.) {
          float beam=smoothstep(.04,.35,abs(sun.y))*(1.-skyState.z);
          result*=1.-shade(p)*beam*.32;
        }
      #endif
      foam=clamp(foam,0.,1.);
      result=mix(result,vec3(.79,.84,.82)*lightTint,foam*(.055+.87*sea));
      #ifdef HIKER
        result=mix(result,vec3(.78,.88,.92)*lightTint,rings*.25);
      #endif
      float dist=distance(cameraPosition,p);
      result=mix(result,hazeColor,max(fogAmount(dist,0.),smoothstep(160.,2100.,dist)));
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
  scene.add(lake)
  if (game) lake.renderOrder = 10
  const reverse = camera.clone()
  return function reflect() {
    reverse.copy(camera)
    reverse.position.y *= -1
    reverse.rotation.x *= -1
    reverse.layers.disable(1)
    uniforms.mirrorPass.value = 1
    lake.visible = false
    renderer.setRenderTarget(mirror)
    renderer.render(scene, reverse)
    renderer.setRenderTarget(null)
    lake.visible = true
    uniforms.mirrorPass.value = 0
  }
}
