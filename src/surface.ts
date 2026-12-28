const vertex = `#version 300 es
in vec2 aPoint;
out vec2 vUv;
uniform vec2 uFit;
uniform vec2 uPointer;
uniform vec2 uFrame;
uniform float uPresence;
uniform float uTension;
uniform float uPull;
uniform float uProgress;

void main() {
  vec2 p = aPoint;
  vUv = vec2(p.x, -p.y) * 0.5 + 0.5;

  vec2 d = (p - uPointer) * uFrame;
  float field = exp(-dot(d, d) * 3.1);
  float interior = (1.0 - p.x * p.x) * (1.0 - p.y * p.y);
  // Keep the center flat; only the outer bands deform.
  float flex = smoothstep(0.58, 0.94, abs(p.x));
  float travel = 4.0 * uProgress * (1.0 - uProgress);
  float z = field * interior * (0.15 * uPresence + 0.26 * uPull);
  z += travel * interior * (0.07 + 0.09 * sin(p.x * 2.1 + p.y * 0.8));
  z += uTension * sin(p.x * 1.8 + p.y * 0.9) * interior * 0.19;
  z *= flex;
  p += (d * uPresence * -0.12 + vec2(uTension * 0.13, 0.0)) * field * interior * flex;

  // Rotate the entire print about its center; clip-space w supplies perspective.
  float xTilt = uPointer.y * (0.075 * uPresence + 0.06 * uPull) * flex;
  float yTilt = (uPointer.x * 0.06 * uPresence + uTension * 0.12) * flex;
  vec3 q = vec3(p * uFrame, z);
  q.xz = mat2(cos(yTilt), -sin(yTilt), sin(yTilt), cos(yTilt)) * q.xz;
  q.yz = mat2(cos(xTilt), sin(xTilt), -sin(xTilt), cos(xTilt)) * q.yz;
  float w = 1.0 - q.z * 0.42;
  float inset = 1.0 - flex * (0.022 * uPresence + 0.042 * abs(uTension) + 0.023 * uPull + 0.016 * travel);
  vec2 projected = q.xy / uFrame * uFit * inset;
  // Keep the outer columns on the viewport edges while the interior flexes.
  projected.x = mix(projected.x, aPoint.x * w, smoothstep(0.72, 1.0, abs(aPoint.x)));
  gl_Position = vec4(projected, 0.0, w);
}`

const fragment = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 color;
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform vec2 uFrontFit;
uniform vec2 uBackFit;
uniform vec2 uPointer;
uniform float uPresence;
uniform float uTension;
uniform float uPull;
uniform float uProgress;

vec3 printSample(sampler2D sheet, vec2 fit, vec2 point) {
  vec2 uv = (point - 0.5) / fit + 0.5;
  vec4 ink = texture(sheet, uv);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec3(1.0);
  return mix(vec3(1.0), ink.rgb, ink.a);
}

vec3 paperLight(vec3 ink, float exposure) {
  float luminance = dot(ink, vec3(0.2126, 0.7152, 0.0722));
  // Highlights lift first; dense printed marks retain more contrast in the moving light.
  float highlight = mix(0.56, 1.0, smoothstep(0.08, 0.85, luminance));
  vec3 screened = 1.0 - (1.0 - ink) * (1.0 - clamp(exposure * highlight, 0.0, 1.0));
  return screened;
}

float paperEdge(vec2 point, vec2 fit, float width, float motion) {
  float y = (point.y - 0.5) / fit.y + 0.5;
  float distanceToEdge = min(y, 1.0 - y);
  if (distanceToEdge < 0.0) return 0.0;
  return mix(1.0, smoothstep(0.0, width, distanceToEdge), motion);
}

float density(sampler2D sheet, vec2 uv, vec2 fit) {
  // Coarse mip levels follow large tonal features, not individual printed letters.
  vec2 source = clamp((uv - 0.5) / fit + 0.5, 0.0, 1.0);
  return 1.0 - dot(textureLod(sheet, source, 6.0).rgb, vec3(0.2126, 0.7152, 0.0722));
}

float keepInPrint(float origin, float amount) {
  float room = amount > 0.0 ? 1.0 - origin : origin;
  return origin + sign(amount) * room * (1.0 - exp(-abs(amount) / max(room, 0.001)));
}

void main() {
  float progress = uProgress;
  if (progress == 0.0 && uPresence == 0.0 && uTension == 0.0 && uPull == 0.0) {
    color = vec4(printSample(uFront, uFrontFit, vUv), 1.0);
    return;
  }
  float travel = 4.0 * progress * (1.0 - progress);
  vec2 uv = vUv;
  vec2 p = uv - 0.5;
  float lateral = smoothstep(0.58, 0.94, abs(p.x) * 2.0);
  float flex = lateral;
  float holdEdge = smoothstep(0.78, 1.0, abs(p.x) * 2.0);
  // A shared pan and uniform scale give the print motion without warping its lettering.
  // Taper only at the frame perimeter so the viewport never opens a side gutter.
  float pushIn = 0.11 * travel + 0.025 * uPull;
  vec2 glide = vec2(0.048 * travel + 0.047 * uTension + 0.026 * uPointer.x * uPresence,
                    -0.032 * travel - 0.019 * uPointer.y * uPresence);
  vec2 gate = vec2(1.0 - holdEdge, 1.0 - smoothstep(0.76, 1.0, abs(p.y) * 2.0));
  vec2 movingUv = uv + (glide - p * pushIn) * gate;
  // The two prints share that motion, but only one is visible at a time in the center.
  vec3 cleanFront = printSample(uFront, uFrontFit, movingUv);
  vec3 cleanBack = printSample(uBack, uBackFit, movingUv);
  vec3 centerPrint = mix(cleanFront, cleanBack, step(0.5, progress));
  vec2 pointer = vec2(uPointer.x, -uPointer.y) * 0.5 + 0.5;
  vec2 delta = uv - pointer;
  float lens = exp(-dot(delta, delta) * 12.0);
  float interior = 16.0 * uv.x * (1.0 - uv.x) * uv.y * (1.0 - uv.y);
  float frontInk = density(uFront, uv, uFrontFit);
  float backInk = density(uBack, uv, uBackFit);
  float strength = travel * 0.85 + uPresence * 0.31 + uPull * 0.23 + abs(uTension) * 0.14;

  // The moving sheet stretches horizontally and pinches vertically toward its sides.
  float edge = smoothstep(0.0, 0.52, abs(p.x));
  vec2 pinned = 1.0 - 4.0 * p * p;
  vec2 q = movingUv + vec2(p.x * edge * 0.36, -p.y * edge * 0.64) * strength * pinned * flex;
  float ink = mix(frontInk, backInk, progress);
  q += interior * lens * uPresence * vec2(-delta.x * 0.16, -delta.y * (0.12 + ink * 0.35)) * flex;
  q.y += interior * (ink - 0.25) * (travel * 0.14 + abs(uTension) * 0.055) * flex;
  q.x += interior * uTension * (0.046 + 0.024 * sin(uv.y * 5.2)) * flex;

  // Two proportionally mapped prints move through a shared white field.
  float sweep = 0.42 * lateral;
  float bow = sin(p.y * 3.3 + ink * 1.7) * travel * 0.065 * flex;
  vec2 outgoing = q + vec2(sweep * progress + bow, 0.035 * travel * p.y * flex);
  vec2 incoming = q - vec2(sweep * (1.0 - progress) - bow, 0.035 * travel * p.y * flex);
  outgoing.x = keepInPrint(uv.x, (outgoing.x - uv.x) * (1.0 - holdEdge));
  incoming.x = keepInPrint(uv.x, (incoming.x - uv.x) * (1.0 - holdEdge));
  float motion = clamp(travel * 0.94 + uPresence * 0.23 + uPull * 0.17 + abs(uTension) * 0.24, 0.0, 1.0);
  float margin = 0.025 + travel * 0.17 + abs(uTension) * 0.034;
  float pointerLight = lens * (0.08 * uPresence + 0.08 * uPull);

  if (progress <= 0.0) {
    float coverage = paperEdge(q, uFrontFit, margin, motion);
    vec3 edgePrint = mix(vec3(1.0), paperLight(printSample(uFront, uFrontFit, q), pointerLight), coverage);
    color = vec4(mix(centerPrint, edgePrint, lateral), 1.0);
  } else {
    float frontWeight = paperEdge(outgoing, uFrontFit, margin, motion)
                       * (1.0 - smoothstep(0.32, 1.0, progress));
    float backWeight = paperEdge(incoming, uBackFit, margin, motion)
                      * smoothstep(0.0, 0.68, progress);
    float coverage = 1.0 - (1.0 - frontWeight) * (1.0 - backWeight);
    float whiteLift = pointerLight + travel * (0.16 + 0.32 * (1.0 - coverage));
    vec3 front = printSample(uFront, uFrontFit, outgoing);
    vec3 back = printSample(uBack, uBackFit, incoming);
    vec3 image = (frontWeight * front + backWeight * back) / max(0.0001, frontWeight + backWeight);
    vec3 edgePrint = mix(vec3(1.0), paperLight(image, whiteLift), coverage);
    color = vec4(mix(centerPrint, edgePrint, lateral), 1.0);
  }
}`

const frameRatio = 900 / 1027
const driftDuration = 4.6
const resumeDelay = 4500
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
  const names = ['uFit', 'uFrame', 'uPointer', 'uPresence', 'uTension', 'uPull', 'uFront', 'uBack', 'uFrontFit', 'uBackFit', 'uProgress'] as const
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
    draw(a: Texture, b: Texture, progress: number, width: number, height: number, x: number, y: number, hover: number, bend: number, pull: number) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(width, height), viewport[0] / width, viewport[1] / height)
      const w = Math.max(1, Math.round(width * dpr))
      const h = Math.max(1, Math.round(height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(uniform.uFit, 1, width / (height * frameRatio))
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
      gl.uniform1f(uniform.uProgress, progress)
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
  onIndex: (index: number, automatic: boolean) => void,
  onRendering: (ready: boolean) => void,
) {
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const count = sources.length
  const images: HTMLImageElement[] = []
  const slots: (Texture | undefined)[] = Array(count)
  let renderer = createRenderer(canvas)
  let target = 0, position = 0, velocity = 0, index = 0
  let x = 0, y = 0, wantedX = 0, wantedY = 0
  let hover = 0, wantedHover = 0, pull = 0, bend = 0
  let raf = 0, last = 0, wheelTimer = 0, wheelStart = 0
  let idleTimer = 0, resumeAt = 0, paused = false
  let drift: { from: number; elapsed: number } | undefined
  let width = stage.clientWidth, height = stage.clientHeight
  let visible = false
  let drag: {
    id: number; x: number; y: number; start: number; origin: number
    at: number; sample: number; speed: number; axis?: 'x' | 'y'
  } | undefined

  function wake() {
    if (!raf && !document.hidden) {
      last = performance.now()
      raf = requestAnimationFrame(render)
    }
  }

  function render(now: number) {
    raf = 0
    if (document.hidden) return
    const dt = clamp((now - last) / 1000, 1 / 240, 1 / 24)
    last = now
    const staticMode = media.matches || !renderer
    const canDrift = !staticMode && !paused && !drag && !wheelTimer && now >= resumeAt && count > 1
    if (canDrift && !drift && position === target && Number.isInteger(target) &&
        slots[wrap(target, count)] && slots[wrap(target + 1, count)]) {
      drift = { from: target, elapsed: 0 }
    }
    const automatic = Boolean(canDrift && drift)
    const ease = (from: number, to: number, rate: number) =>
      staticMode || Math.abs(to - from) < 0.0005 ? to : from + (to - from) * (1 - Math.exp(-rate * dt))
    if (staticMode) {
      if (drift) target = Math.round(target)
      drift = undefined
      position = Math.round(target)
      velocity = 0
    } else if (canDrift && drift) {
      drift.elapsed += dt
      const t = Math.min(1, drift.elapsed / driftDuration)
      // One horizontal transport phase drives both prints and the surrounding white field.
      const progress = t * t * (3 - 2 * t)
      velocity = 6 * t * (1 - t) / driftDuration
      target = position = drift.from + progress
      if (t === 1) drift = undefined
    } else {
      // Critically damped tracking: direct while held, with a longer coast after release.
      const rate = drag ? 32 : wheelTimer ? 20 : 9
      const error = position - target
      const advance = velocity + rate * error
      const falloff = Math.exp(-rate * dt)
      position = target + (error + advance * dt) * falloff
      velocity = (velocity - rate * advance * dt) * falloff
      if (Math.abs(position - target) < 0.0004 && Math.abs(velocity) < 0.006) {
        position = target
        velocity = 0
      }
    }
    const nextIndex = wrap(Math.round(position), count)
    if (index !== nextIndex) {
      index = nextIndex
      onIndex(index, automatic)
    }
    x = ease(x, wantedX, 15)
    y = ease(y, wantedY, 15)
    hover = ease(hover, staticMode ? 0 : wantedHover, 11)
    pull = ease(pull, drag?.axis && !staticMode ? 1 : 0, 10)
    const speed = clamp(velocity * 0.23, -1, 1)
    bend = ease(bend, speed, Math.abs(speed) > Math.abs(bend) ? 15 : 6)

    const floor = Math.floor(position)
    const a = slots[wrap(floor, count)]
    const b = slots[wrap(floor + 1, count)]
    const first = a ?? b ?? slots.find(Boolean)
    if (renderer && first && width && height && (visible || a || images[wrap(floor, count)]?.complete)) {
      const progress = a && b && count > 1 ? position - floor : 0
      renderer.draw(first, b ?? first, progress, width, height, x, y, hover, bend, pull)
      if (!visible) onRendering(visible = true)
    }
    if (renderer && !staticMode && (automatic || position !== target || velocity !== 0 || x !== wantedX || y !== wantedY ||
      hover !== wantedHover || bend !== 0 || pull !== (drag?.axis ? 1 : 0))) {
      raf = requestAnimationFrame(render)
    }
  }

  function choose(next: number) {
    target = next
    wake()
  }
  function holdDrift() {
    drift = undefined
    resumeAt = performance.now() + resumeDelay
    clearTimeout(idleTimer)
    idleTimer = window.setTimeout(wake, resumeDelay + 32)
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
    holdDrift()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1
    const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX
    if (!wheelTimer) wheelStart = Math.round(target)
    choose(target + clamp(delta * unit / 220, -0.78, 0.78))
    clearTimeout(wheelTimer)
    wheelTimer = window.setTimeout(snapWheel, 150)
  }
  function track(event: PointerEvent) {
    const box = stage.getBoundingClientRect()
    const sheetWidth = Math.max(1, width)
    const sheetHeight = sheetWidth / frameRatio
    const px = (event.clientX - box.left - width / 2) * 2 / sheetWidth
    const py = (height / 2 - (event.clientY - box.top)) * 2 / sheetHeight
    wantedX = clamp(px, -1, 1)
    wantedY = clamp(py, -1, 1)
    wantedHover = drag || (event.pointerType !== 'touch' && Math.abs(px) <= 1 && Math.abs(py) <= 1) ? 1 : 0
  }
  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || drag) return
    holdDrift()
    snapWheel()
    const start = Math.round(target)
    const origin = renderer && !media.matches ? position : start
    target = origin
    velocity = 0
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, start, origin,
      at: event.timeStamp, sample: origin, speed: 0,
    }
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
        const travel = clamp(Math.min(width, height) * 0.42, 115, 360)
        const next = drag.origin + distance / travel
        const elapsed = clamp((event.timeStamp - drag.at) / 1000, 1 / 240, 0.15)
        drag.speed += (clamp((next - drag.sample) / elapsed, -8, 8) - drag.speed) * (1 - Math.exp(-22 * elapsed))
        drag.at = event.timeStamp
        drag.sample = next
        choose(next)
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
    const recent = Math.exp(-Math.max(0, event.timeStamp - drag.at) / 65)
    const coast = !media.matches && renderer ? clamp(drag.speed * recent * 0.11, -0.78, 0.78) : 0
    const distance = target + coast - drag.start
    const next = cancelled || !drag.axis ? drag.start
      : Math.abs(distance) > 0.2 && Math.abs(distance) < 0.5
        ? drag.start + Math.sign(distance) : Math.round(target + coast)
    drag = undefined
    if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId)
    track(event)
    if (cancelled) wantedHover = 0
    holdDrift()
    choose(next)
  }
  function key(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || drag) return
    const current = Math.round(target)
    const cycleStart = current - wrap(current, count)
    switch (event.key) {
      case ' ':
        event.preventDefault()
        if (event.repeat || media.matches || !renderer) return
        paused = !paused
        drift = undefined
        resumeAt = 0
        clearTimeout(wheelTimer)
        wheelTimer = 0
        choose(current)
        return
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': choose(current - 1); break
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': choose(current + 1); break
      case 'Home': choose(cycleStart); break
      case 'End': choose(cycleStart + count - 1); break
      default: return
    }
    holdDrift()
    clearTimeout(wheelTimer)
    wheelTimer = 0
    event.preventDefault()
  }
  function visibility() {
    if (document.hidden) {
      cancelAnimationFrame(raf)
      raf = 0
    } else {
      wake()
    }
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
  document.addEventListener('visibilitychange', visibility, { signal })
  window.addEventListener('resize', resize, { signal })
  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  wake()

  return () => {
    listeners.abort()
    observer.disconnect()
    cancelAnimationFrame(raf)
    clearTimeout(wheelTimer)
    clearTimeout(idleTimer)
    images.forEach((image) => { image.onload = null; image.onerror = null })
    renderer?.dispose()
  }
}
