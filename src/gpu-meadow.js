import { grassRange } from '../game/quality.js'
import { Matrix4 } from 'three'

const sceneData = `
struct Frame {
  vp: mat4x4f,
  eye: vec4f,
  planes: array<vec4f, 6>,
}
struct Plant {
  root: vec4f,
  traits: vec4f,
}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> plants: array<Plant>;
`

const select = range => sceneData + `
struct Draw {
  vertices: u32,
  count: atomic<u32>,
  first: u32,
  base: u32,
}
@group(0) @binding(2) var<storage, read_write> visible: array<u32>;
@group(0) @binding(3) var<storage, read_write> args: Draw;
@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(frame.eye.w)) { return; }
  let plant = plants[id.x];
  let seed = plant.traits.x;
  let d = distance(frame.eye.xyz, plant.root.xyz);
  var reach = 17.0 + seed * 7.0;
  if (seed < 0.2) { reach = 32.0 + seed * 40.0; }
  if (seed < 0.04) { reach = ${range.start}.0 + seed * ${range.spread}.0; }
  if (d > reach + 0.01 || d < 0.649) { return; }
  let center = vec4f(plant.root.xyz + vec3f(0.0, plant.root.w * 0.5, 0.0), 1.0);
  let radius = select(1.65, 0.86, d < 12.0) + plant.root.w * 2.0;
  for (var i = 0u; i < 6u; i++) {
    if (dot(center, frame.planes[i]) < -radius) { return; }
  }
  visible[atomicAdd(&args.count, 1u)] = id.x;
}`

const draw = sceneData + `
@group(0) @binding(2) var<storage, read> visible: array<u32>;
struct Vertex {
  @builtin(position) pos: vec4f,
  @location(0) tint: vec3f,
}
@vertex
fn blade(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Vertex {
  let plant = plants[visible[i]];
  let t = select(0.0, 1.0, v == 2u);
  let side = normalize(vec2f(frame.eye.z - plant.root.z, plant.root.x - frame.eye.x) + vec2f(0.00001));
  let shift = side * select(select(-0.14, 0.14, v == 1u), plant.traits.x * 0.2 - 0.1, v == 2u);
  let p = plant.root.xyz + vec3f(shift.x, t * plant.root.w, shift.y);
  var clip = frame.vp * vec4f(p, 1.0);
  clip.z = (clip.z + clip.w) * 0.5;
  return Vertex(clip, mix(vec3f(0.11, 0.28, 0.16), vec3f(0.87, 0.92, 0.38), t));
}
@fragment
fn color(v: Vertex) -> @location(0) vec4f { return vec4f(v.tint, 1.0); }`

async function create(canvas, capacity, label) {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw Error('WebGPU unavailable')
  const device = await adapter.requestDevice()
  const context = canvas.getContext('webgpu')
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format })
  const buffer = (size, usage) => device.createBuffer({ size, usage })
  const U = GPUBufferUsage
  const frame = buffer(176, U.UNIFORM | U.COPY_DST)
  const plants = buffer(capacity * 32, U.STORAGE | U.COPY_DST)
  const visible = buffer(capacity * 4, U.STORAGE)
  const args = buffer(16, U.STORAGE | U.INDIRECT | U.COPY_DST | U.COPY_SRC)
  const result = buffer(4, U.MAP_READ | U.COPY_DST)
  device.queue.writeBuffer(args, 0, new Uint32Array([3, 0, 0, 0]))
  const compute = await device.createComputePipelineAsync({
    layout: 'auto', compute: { module: device.createShaderModule({ code: select(grassRange()) }), entryPoint: 'cull' },
  })
  const module = device.createShaderModule({ code: draw })
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto', vertex: { module, entryPoint: 'blade' },
    fragment: { module, entryPoint: 'color', targets: [{ format }] },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
  })
  const depth = device.createTexture({
    size: [canvas.width, canvas.height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT,
  }).createView()
  const group = (pipeline, buffers) => device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
  })
  const selection = group(compute, [frame, plants, visible, args])
  const render = group(pipeline, [frame, plants, visible])
  const vp = new Matrix4()
  const data = new Float32Array(44)
  const packed = new Float32Array(capacity * 8)
  let count = 0, lost = false, nextRead = 0
  device.lost.then(() => {
    lost = true
    label.textContent = 'WebGPU device lost'
  })
  return (tiles, changed, view, camera) => {
    if (lost) return
    if (changed) {
      count = 0
      for (const { cell } of tiles) {
        packed.set(cell.data, count * 8)
        count += cell.data.length / 8
      }
      if (count) device.queue.writeBuffer(plants, 0, packed, 0, count * 8)
    }
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray(data)
    camera.position.toArray(data, 16)
    data[19] = count
    view.planes.forEach((plane, i) => {
      plane.normal.toArray(data, 20 + i * 4)
      data[23 + i * 4] = plane.constant
    })
    device.queue.writeBuffer(frame, 0, data)
    const encoder = device.createCommandEncoder()
    encoder.clearBuffer(args, 4, 4)
    const cull = encoder.beginComputePass()
    cull.setPipeline(compute)
    cull.setBindGroup(0, selection)
    cull.dispatchWorkgroups(Math.ceil(count / 64))
    cull.end()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear',
        storeOp: 'store', clearValue: [.05, .1, .14, 1] }],
      depthStencilAttachment: { view: depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, render)
    pass.drawIndirect(args, 0)
    pass.end()
    const read = performance.now() >= nextRead && result.mapState === 'unmapped'
    if (read) nextRead = performance.now() + 500
    if (read) encoder.copyBufferToBuffer(args, 4, result, 0, 4)
    device.queue.submit([encoder.finish()])
    if (read) {
      const total = count
      result.mapAsync(GPUMapMode.READ).then(() => {
        const drawn = new Uint32Array(result.getMappedRange())[0]
        result.unmap()
        label.textContent = 'WebGPU grass · ' + drawn + ' / ' + total
      }).catch(() => { label.textContent = 'WebGPU readback unavailable' })
    }
  }
}

export function gpuMeadow(capacity) {
  const panel = document.createElement('aside')
  panel.id = 'gpu-meadow'
  panel.style.cssText = 'position:fixed;top:90px;right:16px;z-index:100;background:#101c20;color:white;font:13px system-ui;padding:7px;pointer-events:none'
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 270
  canvas.style.cssText = 'display:block;width:min(320px,40vw);height:auto'
  const label = document.createElement('div')
  label.textContent = 'Starting WebGPU'
  panel.append(canvas, label)
  document.body.append(panel)
  let run, latest
  create(canvas, capacity, label).then(render => {
    run = render
    if (latest) render(...latest)
  }).catch(error => {
    canvas.hidden = true
    canvas.style.display = 'none'
    label.textContent = 'WebGPU preview unavailable'
    console.warn(error)
  })
  return (tiles, changed, view, camera) => {
    if (run) run(tiles, changed, view, camera)
    else latest = [tiles, true, view, camera]
  }
}
