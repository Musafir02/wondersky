import * as T from 'three'
import { mulberry32 } from '../src/core.js'
import { scene, uniforms, camera } from '../src/world.js'
import { gorgeX, gorgeZ } from './gorge-terrain.js'

const daySeconds = 720
const forecast = ['clear', 'fog', 'rain', 'storm', 'rain', 'clear', 'snow']
const weather = {
  clear: { cloud: 0, mist: 0, rain: 0, snow: 0 },
  fog: { cloud: 0.66, mist: 0.022, rain: 0, snow: 0 },
  rain: { cloud: 0.78, mist: 0.004, rain: 0.6, snow: 0 },
  storm: { cloud: 1, mist: 0.007, rain: 1, snow: 0 },
  snow: { cloud: 0.72, mist: 0.009, rain: 0, snow: 1 },
}

// Wrap the moving particles in world space so they pass the player in flight.
function precipitation(snow, compact) {
  const count = (compact ? 1900 : 3200) * (snow ? 2 : 1)
  const random = mulberry32(snow ? 739 : 538)
  const positions = []
  for (let i = 0; i < count; i++) {
    const point = [random(), random(), random()]
    positions.push(...point)
    if (!snow) positions.push(...point)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const material = new T.ShaderMaterial({
    defines: snow ? { SNOW: 1 } : {},
    uniforms: {
      clockTime: uniforms.clockTime,
      strength: { value: 0 },
      brightness: { value: 1 },
      pixels: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float clockTime, strength, pixels;
      varying float alpha;
      void main() {
        float seed = position.x;
        vec3 p = position * 26.;
        #ifdef SNOW
          p.x += clockTime*.8 + sin(clockTime*1.8 + p.z)*.55;
          p.y -= clockTime*(.95 + seed*.95);
          p.z += cos(clockTime + p.x)*.36;
        #else
          p += vec3(2.6, -18.-seed*6., .85)*clockTime;
        #endif
        p = mod(p - cameraPosition + 13., 26.) - 13.;
        vec3 local = p + cameraPosition - vec3(${gorgeX}.0, 0., ${gorgeZ}.0);
        if(abs(local.x)<7. && local.y<10. && local.z<0. && local.z>-22.){
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        float d = length(p);
        alpha = strength * (1.-smoothstep(8.,13.,d)) * smoothstep(.7,2.,d);
        #ifdef SNOW
          gl_PointSize = clamp(pixels*(.024 + seed*.035)/max(d,1.),2.,11.);
        #else
          p += vec3(-.055,.42,-.018)*float(gl_VertexID % 2);
        #endif
        alpha *= smoothstep(.0,.3,p.y + cameraPosition.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p + cameraPosition,1.);
      }`,
    fragmentShader: `
      uniform float brightness;
      varying float alpha;
      void main() {
        #ifdef SNOW
          float opacity = 1.-smoothstep(.18,.5,length(gl_PointCoord-.5));
        #else
          float opacity = .44;
        #endif
        gl_FragColor = vec4(vec3(.84,.92,1.)*brightness,opacity*alpha);
      }`,
  })
  const mesh = snow ? new T.Points(geometry, material) : new T.LineSegments(geometry, material)
  mesh.layers.set(1)
  mesh.frustumCulled = false
  mesh.renderOrder = 12
  scene.add(mesh)
  return (amount, brightness) => {
    mesh.visible = amount > 0.005
    material.uniforms.strength.value = amount
    material.uniforms.brightness.value = brightness
    material.uniforms.pixels.value = innerHeight * Math.min(2, devicePixelRatio)
  }
}

// Float golden pollen above lowland meadows. At dusk it glows like fireflies.
function meadowLights(compact) {
  const random = mulberry32(4079)
  const positions = new Float32Array((compact ? 76 : 144) * 3)
  for (let i = 0; i < positions.length; i++) positions[i] = random()
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform float clockTime;
      uniform vec4 skyState;
      varying float glow;
      void main(){
        float t=clockTime*.63+position.z*37.;
        vec3 p=position*vec3(32.,9.,32.);
        p+=vec3(.47*clockTime+sin(t),sin(t*1.6)*.42,cos(t)*.96);
        vec3 span=vec3(32.,9.,32.);
        p=mod(p-cameraPosition+.5*span,span)-.5*span;
        float r=length(p);
        float fade=(1.-smoothstep(11.,16.,r))*smoothstep(1.,3.,r);
        float h=cameraPosition.y+p.y;
        fade*=smoothstep(.4,1.4,h)*(1.-smoothstep(45.,66.,h))*(1.-smoothstep(3.,4.5,abs(p.y)));
        glow=fade*(.5+.5*sin(t*3.))*(1.-skyState.z)*mix(1.,.51,skyState.x);
        gl_PointSize=clamp(108./max(r,1.),4.,23.)*(1.-.49*skyState.x);
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+p,1.);
      }`,
    fragmentShader: `
      varying float glow;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(1.,.84,.4,glow*(exp(-9.*r)+1.-smoothstep(.025,.15,r)));
      }`,
  })
  const points = new T.Points(geometry, material)
  points.layers.set(1)
  points.frustumCulled = false
  scene.add(points)
}

export function atmosphere(compact) {
  meadowLights(compact)
  const key = new T.DirectionalLight()
  const fill = new T.HemisphereLight(0xbce4ff, 0x9a9cc0)
  scene.add(key, fill)
  scene.fog = new T.FogExp2(0, 0)
  const rain = precipitation(false, compact)
  const snow = precipitation(true, compact)
  const slider = document.getElementById('hour')
  const clock = document.getElementById('timeLabel')
  const picker = document.getElementById('weather')
  const state = { ...weather.clear, flash: 0, thunder: false }
  let hour = 16.75
  let stormTime = 0
  let nextStrike = 2
  let rumbleAt = Infinity
  const random = mulberry32(823)
  function showTime() {
    const minutes = Math.floor(hour * 60 + 1e-6)
    clock.textContent = [Math.floor(hour), minutes % 60].map((v) => String(v).padStart(2, '0')).join(':')
    slider.value = hour
  }
  slider.oninput = () => {
    hour = Number(slider.value)
    showTime()
  }
  showTime()
  picker.onchange = () => {
    state.flash = stormTime = 0
    nextStrike = 2
    rumbleAt = Infinity
  }
  const direction = uniforms.sun.value
  const light = uniforms.lightTint.value
  const haze = uniforms.hazeColor.value
  const dusk = new T.Vector3(1, 0.55, 0.31)
  const overcast = new T.Vector3(0.61, 0.69, 0.75)
  const blue = new T.Color(0x91baff)
  const warm = new T.Color(0xffac73)
  const white = new T.Color(0xfff4de)
  const afternoon = new T.Color(0xffe5b9)
  function startHike() {
    hour = 14.5
    showTime()
    picker.value = 'clear'
    picker.onchange()
  }
  function update(time, dt, hiking = false) {
    hour = (hour + dt * 24 / daySeconds * (hiking ? .12 : 1)) % 24
    const mode = picker.value === 'auto' ? forecast[Math.floor(time / 70) % forecast.length] : picker.value
    const target = weather[mode]
    for (const field of Object.keys(target)) {
      state[field] = T.MathUtils.damp(state[field], target[field], picker.value === 'auto' ? 0.32 : 3, dt)
    }
    state.thunder = false
    state.flash = Math.max(0, state.flash - dt * 2.15)
    if (mode === 'storm') {
      stormTime += dt
      if (stormTime >= nextStrike) {
        state.flash = 1
        uniforms.strike.value = -Math.PI / 2 + camera.rotation.y + (random() - 0.5) * Math.min(1.25, camera.aspect)
        nextStrike = stormTime + 7 + random() * 7
        rumbleAt = stormTime + 0.8 + random() * 1.4
      }
      if (stormTime >= rumbleAt) {
        state.thunder = true
        rumbleAt = Infinity
      }
    } else {
      stormTime = 0
      nextStrike = 2
      rumbleAt = Infinity
    }
    const phase = (hour - 6) * Math.PI / 12
    const elevation = Math.sin(phase)
    const day = T.MathUtils.smoothstep(elevation, -0.22, 0.22)
    const sunset = 1 - T.MathUtils.smoothstep(Math.abs(elevation), 0.02, 0.36)
    const { cloud, mist, flash } = state
    const warmth = sunset * (1 - cloud)
    const daylight = day * (1 - cloud * 0.48)
    // Low side light at the riverbank at 16:45 (about 22 degrees above the horizon).
    direction.set(-Math.cos(phase), 1.2 * elevation, -.55 * elevation).normalize()
    const lowSun = day * (1 - cloud) * (1 - T.MathUtils.smoothstep(direction.y, .33, .73))
    uniforms.lowSun.value = lowSun
    uniforms.skyState.value.set(day, warmth, cloud, flash)
    uniforms.mist.value = mist
    light.set(0.21 + 0.79 * daylight, 0.32 + 0.68 * daylight, 0.52 + 0.48 * daylight)
    light.x += warmth * 0.21
    light.z -= warmth * 0.19
    light.addScalar(flash * 0.34)
    haze.set(.66 + .08 * lowSun, .865 + .012 * lowSun, 1.0 - .014 * lowSun).lerp(dusk, warmth).lerp(overcast, cloud)
    haze.multiply(light).addScalar(flash * 0.13)
    scene.fog.color.setRGB(haze.x, haze.y, haze.z, T.SRGBColorSpace)
    scene.fog.density = mist * 0.75
    key.position.copy(direction).multiplyScalar(elevation < 0 ? -1 : 1)
    key.color.copy(blue).lerp(white, day).lerp(afternoon, lowSun).lerp(warm, warmth)
    const beam = T.MathUtils.smoothstep(Math.abs(direction.y), 0, 0.13)
    key.intensity = (0.52 + 2.73 * day + .34 * lowSun) * (1 - 0.85 * cloud) * (1 - 0.6 * sunset) * beam + flash * 2
    fill.intensity = 0.46 + 1.22 * day - .22 * lowSun - 0.44 * cloud * day + flash * 1.8
    fill.color.copy(blue).lerp(white, day * 0.47)
    rain(state.rain, 0.58 + 0.32 * day + flash)
    snow(state.snow, 0.65 + 0.35 * day + flash)
    return state
  }
  return { update, showTime, startHike }
}
