const vertex = `#version 300 es
in vec2 aPoint;
out vec2 vUv;
uniform vec2 uFit;
uniform vec2 uPointer;
uniform vec2 uFrame;
uniform float uPresence;
uniform float uTension;
uniform float uPull;

void main() {
  vec2 p = aPoint;
  vUv = vec2(p.x, -p.y) * 0.5 + 0.5;

  vec2 d = (p - uPointer) * uFrame;
  float field = exp(-dot(d, d) * 3.1);
  float interior = (1.0 - p.x * p.x) * (1.0 - p.y * p.y);
  float z = field * interior * (0.15 * uPresence + 0.26 * uPull);
  z += uTension * sin(p.x * 1.8 + p.y * 0.9) * interior * 0.22;
  p += (d * uPresence * -0.12 + vec2(uTension * 0.13, 0.0)) * field * interior;

  // Rotate the entire print about its center; clip-space w supplies perspective.
  float xTilt = uPointer.y * (0.075 * uPresence + 0.06 * uPull);
  float yTilt = uPointer.x * 0.08 * uPresence + uTension * 0.12;
  vec3 q = vec3(p * uFrame, z);
  q.xz = mat2(cos(yTilt), -sin(yTilt), sin(yTilt), cos(yTilt)) * q.xz;
  q.yz = mat2(cos(xTilt), sin(xTilt), -sin(xTilt), cos(xTilt)) * q.yz;
  float w = 1.0 - q.z * 0.42;
  float inset = 1.0 - 0.035 * uPresence - 0.055 * abs(uTension) - 0.035 * uPull;
  gl_Position = vec4(q.xy / uFrame * uFit * inset, 0.0, w);
}`

const fragment = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 color;
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform vec2 uFrontFit;
uniform vec2 uBackFit;
uniform float uMix;

vec3 printSample(sampler2D sheet, vec2 fit) {
  vec2 uv = (vUv - 0.5) / fit + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec3(1.0);
  vec4 ink = texture(sheet, uv);
  return mix(vec3(1.0), ink.rgb, ink.a);
}

void main() {
  color = vec4(mix(printSample(uFront, uFrontFit), printSample(uBack, uBackFit), uMix), 1.0);
}`

const frameRatio = 900 / 1027
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
const wrap = (x: number, count: number) => ((x % count) + count) % count
const fit = (subject: number, container: number) =>
  [Math.min(1, subject / container), Math.min(1, container / subject)] as const

type Texture = { handle: WebGLTexture; ratio: number }

function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: false })
  if (!gl) return null

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
    gl.deleteShader(shader)
    return null
  }
  const vs = compile(gl.VERTEX_SHADER, vertex)
  const fs = compile(gl.FRAGMENT_SHADER, fragment)
  const program = gl.createProgram()
  if (program && vs && fs) {
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
  }
  if (vs) gl.deleteShader(vs)
  if (fs) gl.deleteShader(fs)
  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (program) gl.deleteProgram(program)
    return null
  }

  const mesh = gl.createBuffer()
  if (!mesh) {
    gl.deleteProgram(program)
    return null
  }
  const cells = 48
  const vertices: number[] = []
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const a = x * 2 / cells - 1
      const b = y * 2 / cells - 1
      const c = (x + 1) * 2 / cells - 1
      const d = (y + 1) * 2 / cells - 1
      vertices.push(a, b, c, b, a, d, a, d, c, b, c, d)
    }
  }

  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW)
  const point = gl.getAttribLocation(program, 'aPoint')
  gl.enableVertexAttribArray(point)
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0)
  const names = ['uFit', 'uFrame', 'uPointer', 'uPresence', 'uTension', 'uPull', 'uFront', 'uBack', 'uFrontFit', 'uBackFit', 'uMix'] as const
  const uniform = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])) as
    Record<typeof names[number], WebGLUniformLocation | null>
  gl.uniform1i(uniform.uFront, 0)
  gl.uniform1i(uniform.uBack, 1)
  gl.uniform2f(uniform.uFrame, frameRatio, 1)
  gl.clearColor(1, 1, 1, 1)
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array
  const textures: WebGLTexture[] = []

  return {
    upload(image: HTMLImageElement): Texture | undefined {
      let source: HTMLImageElement | HTMLCanvasElement = image
      const { naturalWidth: width, naturalHeight: height } = image
      const scale = Math.min(1, limit / Math.max(width, height))
      if (scale < 1) {
        const copy = document.createElement('canvas')
        copy.width = Math.max(1, Math.floor(width * scale))
        copy.height = Math.max(1, Math.floor(height * scale))
        const ctx = copy.getContext('2d')
        if (!ctx) return
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(image, 0, 0, copy.width, copy.height)
        source = copy
      }
      const handle = gl.createTexture()
      if (!handle) return
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, handle)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.generateMipmap(gl.TEXTURE_2D)
      if (gl.getError() !== gl.NO_ERROR) {
        gl.deleteTexture(handle)
        return
      }
      textures.push(handle)
      return { handle, ratio: width / height }
    },
    draw(a: Texture, b: Texture, blend: number, width: number, height: number, x: number, y: number, hover: number, bend: number, pull: number) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(width, height), viewport[0] / width, viewport[1] / height)
      const w = Math.max(1, Math.round(width * dpr))
      const h = Math.max(1, Math.round(height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(uniform.uFit, ...fit(frameRatio, width / height))
      gl.uniform2f(uniform.uPointer, x, y)
      gl.uniform1f(uniform.uPresence, hover)
      gl.uniform1f(uniform.uTension, bend)
      gl.uniform1f(uniform.uPull, pull)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, a.handle)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, b.handle)
      gl.uniform2f(uniform.uFrontFit, ...fit(a.ratio, frameRatio))
      gl.uniform2f(uniform.uBackFit, ...fit(b.ratio, frameRatio))
      gl.uniform1f(uniform.uMix, blend)
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 2)
    },
    dispose() {
      textures.forEach((texture) => gl.deleteTexture(texture))
      gl.deleteBuffer(mesh)
      gl.deleteProgram(program)
    },
  }
}

export function mountSurface(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  sources: readonly { src: string }[],
  onIndex: (index: number) => void,
  onRendering: (ready: boolean) => void,
) {
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const count = sources.length
  const images: HTMLImageElement[] = []
  const slots: (Texture | undefined)[] = Array(count)
  let renderer = createRenderer(canvas)
  let target = 0, position = 0, index = 0
  let x = 0, y = 0, wantedX = 0, wantedY = 0
  let hover = 0, wantedHover = 0, pull = 0, bend = 0
  let raf = 0, last = 0, wheelTimer = 0, wheelStart = 0
  let width = stage.clientWidth, height = stage.clientHeight
  let visible = false
  let drag: { id: number; x: number; y: number; start: number; axis?: 'x' | 'y' } | undefined

  function wake() {
    if (!raf) {
      last = performance.now()
      raf = requestAnimationFrame(render)
    }
  }

  function render(now: number) {
    raf = 0
    const dt = clamp((now - last) / 1000, 1 / 240, 1 / 24)
    last = now
    const staticMode = media.matches || !renderer
    const ease = (from: number, to: number, rate: number) =>
      staticMode || Math.abs(to - from) < 0.0005 ? to : from + (to - from) * (1 - Math.exp(-rate * dt))
    const old = position
    position = ease(position, staticMode ? Math.round(target) : target, drag ? 19 : 11)
    const nextIndex = wrap(Math.round(position), count)
    if (index !== nextIndex) {
      index = nextIndex
      onIndex(index)
    }
    x = ease(x, wantedX, 15)
    y = ease(y, wantedY, 15)
    hover = ease(hover, staticMode ? 0 : wantedHover, 11)
    pull = ease(pull, drag?.axis && !staticMode ? 1 : 0, 10)
    const speed = staticMode ? 0 : clamp((position - old) / dt * 0.23, -1, 1)
    bend = ease(bend, speed, 10)

    const floor = Math.floor(position)
    const a = slots[wrap(floor, count)]
    const b = slots[wrap(floor + 1, count)]
    const first = a ?? b ?? slots.find(Boolean)
    if (renderer && first && width && height && (visible || a || images[wrap(floor, count)]?.complete)) {
      const f = position - floor
      renderer.draw(first, b ?? first, f * f * (3 - 2 * f), width, height, x, y, hover, bend, pull)
      if (!visible) onRendering(visible = true)
    }
    if (renderer && !staticMode && (position !== target || x !== wantedX || y !== wantedY ||
      hover !== wantedHover || bend !== 0 || pull !== (drag?.axis ? 1 : 0))) {
      raf = requestAnimationFrame(render)
    }
  }

  function choose(next: number) {
    target = next
    wake()
  }
  function snapWheel() {
    if (!wheelTimer) return
    clearTimeout(wheelTimer)
    wheelTimer = 0
    const distance = target - wheelStart
    choose(Math.abs(distance) > 0.18 && Math.abs(distance) < 0.5
      ? wheelStart + Math.sign(distance)
      : Math.round(target))
  }
  function wheel(event: WheelEvent) {
    if (event.ctrlKey || event.metaKey || drag) return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1
    const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX
    if (!wheelTimer) wheelStart = Math.round(target)
    choose(target + clamp(delta * unit / 220, -0.78, 0.78))
    clearTimeout(wheelTimer)
    wheelTimer = window.setTimeout(snapWheel, 150)
  }
  function track(event: PointerEvent) {
    const box = stage.getBoundingClientRect()
    const sheetWidth = Math.max(1, Math.min(width, height * frameRatio))
    const sheetHeight = sheetWidth / frameRatio
    const px = (event.clientX - box.left - width / 2) * 2 / sheetWidth
    const py = (height / 2 - (event.clientY - box.top)) * 2 / sheetHeight
    wantedX = clamp(px, -1, 1)
    wantedY = clamp(py, -1, 1)
    wantedHover = drag || (event.pointerType !== 'touch' && Math.abs(px) <= 1 && Math.abs(py) <= 1) ? 1 : 0
  }
  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || drag) return
    snapWheel()
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: Math.round(target) }
    stage.setPointerCapture(event.pointerId)
    track(event)
    wake()
  }
  function move(event: PointerEvent) {
    if (!event.isPrimary) return
    track(event)
    if (drag?.id === event.pointerId) {
      const dx = drag.x - event.clientX
      const dy = drag.y - event.clientY
      if (!drag.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 6) {
        drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'
      }
      if (drag.axis) {
        const distance = drag.axis === 'x' ? dx : dy
        const travel = clamp(Math.min(width, height) * 0.32, 100, 250)
        choose(drag.start + distance / travel)
      }
    }
    wake()
  }
  function leave() {
    if (!drag) {
      wantedHover = 0
      wake()
    }
  }
  function up(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return
    const cancelled = event.type !== 'pointerup'
    const distance = target - drag.start
    const next = cancelled ? drag.start : Math.abs(distance) > 0.18 && Math.abs(distance) < 0.5
      ? drag.start + Math.sign(distance) : Math.round(target)
    drag = undefined
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId)
    track(event)
    if (cancelled) wantedHover = 0
    choose(next)
  }
  function key(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || drag) return
    const current = Math.round(target)
    const cycleStart = current - wrap(current, count)
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': choose(current - 1); break
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': choose(current + 1); break
      case 'Home': choose(cycleStart); break
      case 'End': choose(cycleStart + count - 1); break
      default: return
    }
    clearTimeout(wheelTimer)
    wheelTimer = 0
    event.preventDefault()
  }
  function resize() {
    width = stage.clientWidth
    height = stage.clientHeight
    wake()
  }
  function lost(event: Event) {
    event.preventDefault()
    renderer = null
    slots.fill(undefined)
    if (visible) onRendering(visible = false)
    wake()
  }
  function restored() {
    renderer = createRenderer(canvas)
    images.forEach((image, i) => {
      if (image.complete && image.naturalWidth) slots[i] = renderer?.upload(image)
    })
    wake()
  }

  sources.forEach(({ src }, i) => {
    const image = new Image()
    images.push(image)
    if (i === 0) image.fetchPriority = 'high'
    image.onload = () => {
      slots[i] = renderer?.upload(image)
      wake()
    }
    image.onerror = wake
    image.src = src
  })
  const listeners = new AbortController()
  const { signal } = listeners
  stage.addEventListener('wheel', wheel, { signal, passive: false })
  stage.addEventListener('pointerdown', down, { signal })
  stage.addEventListener('pointermove', move, { signal })
  stage.addEventListener('pointerleave', leave, { signal })
  stage.addEventListener('pointerup', up, { signal })
  stage.addEventListener('pointercancel', up, { signal })
  stage.addEventListener('lostpointercapture', up, { signal })
  stage.addEventListener('keydown', key, { signal })
  canvas.addEventListener('webglcontextlost', lost, { signal })
  canvas.addEventListener('webglcontextrestored', restored, { signal })
  media.addEventListener('change', wake, { signal })
  window.addEventListener('resize', resize, { signal })
  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  wake()

  return () => {
    listeners.abort()
    observer.disconnect()
    cancelAnimationFrame(raf)
    clearTimeout(wheelTimer)
    images.forEach((image) => { image.onload = null; image.onerror = null })
    renderer?.dispose()
  }
}
