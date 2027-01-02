const vertex = `#version 300 es
in vec2 aPoint;

void main() {
  gl_Position = vec4(aPoint, 0.0, 1.0);
}`

const fragment = `#version 300 es
precision highp float;
out vec4 color;
// Canvas size in device pixels. Position and sharpness are both worked out from the pixel's
// own coordinate, never from anything interpolated or differenced across the geometry
// (varyings, dFdx, dFdy): an iPhone GPU got those wrong along a diagonal, which drew a
// thin line of fully blurred pixels over the artwork.
uniform vec2 uSize;
vec2 vUv;
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform vec2 uFrontFit;
uniform vec2 uBackFit;
uniform vec2 uPointer;
uniform float uPresence;
uniform float uTension;
uniform float uPull;
uniform float uProgress;
uniform float uTime;
// 0 the moment the first print appears, eased to 1 shortly after and held there -
// how much of the loading touch has settled. Only ever read inside the existing
// pointer-distortion branch below (never a branch of its own): it fades the ink in
// from the print's own paper tone through the print's own density/grain, at exactly
// the same pace the distortion itself is letting go.
uniform float uDevelop;
// Per-preview tuning only: how visible the artwork stays at the very start
// (uFloor), how much different regions clear at different moments instead of
// one flat lift (uSpread), the loading touch's peak strength relative to a real
// hover's (uPeak), and whether it develops toward the print's own blurred tone
// (0) or toward flat white, an exposure pull (1) (uBase). The mechanism itself
// never changes between previews - only these four numbers do.
uniform float uFloor;
uniform float uSpread;
uniform float uPeak;
uniform float uBase;
// Normalized height (0-1 of the canvas) of the debug coordinates readout's own DOM
// bar, measured and reported by that component in real pixels - 0 means it isn't
// mounted yet, or has no height. Lets its own yellow live in this shader as a true
// part of the print instead of a separate flat rectangle laid over it.
uniform float uBarFrac;

float hash(vec2 cell) {
  vec3 p = fract(vec3(cell.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float cloud(vec2 point) {
  vec2 cell = floor(point);
  vec2 f = fract(point);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(cell), hash(cell + vec2(1, 0)), f.x),
             mix(hash(cell + vec2(0, 1)), hash(cell + vec2(1, 1)), f.x), f.y);
}

vec3 onPaper(vec4 ink) {
  return mix(vec3(1.0), ink.rgb, ink.a);
}

// Grow new grain and tonal detail from each print's edge palette, not a mirrored image band.
vec3 edgeTexture(sampler2D sheet, vec2 uv, float lod) {
  float edge = step(0.5, uv.y);
  float direction = 1.0 - 2.0 * edge;
  float inward = (uv.y - edge) * direction;
  vec2 anchor = vec2(uv.x, edge + direction * 0.016);
  if (inward >= 0.024) return onPaper(textureLod(sheet, uv, lod));
  if (inward >= 0.0) {
    return onPaper(textureLod(sheet, mix(anchor, uv, smoothstep(0.0, 0.024, inward)), lod));
  }
  float distance = -inward;
  float develop = 1.0 - exp(-distance * 13.0);
  vec2 grainUV = vec2(uv.x, distance + edge * 2.37);
  float broad = cloud(grainUV * 7.0);
  float fine = cloud(grainUV * 36.0);
  float drift = (broad - 0.5) * 0.32 + (fine - 0.5) * 0.07;
  vec2 sampleUV = anchor + develop * vec2(drift, direction * (0.018 + broad * 0.05));
  vec3 sampled = onPaper(textureLod(sheet, sampleUV, mix(lod, 7.0, develop)));
  vec3 tone = onPaper(textureLod(sheet, vec2(0.5, anchor.y + direction * 0.036), 9.0));
  // A floor on top of the tone-driven term, so a near-blank margin (common above/below a
  // portrait photo) still reads as worked paper instead of flat color once extended.
  float variation = 0.04 + 0.12 * (1.0 - dot(tone, vec3(0.299, 0.587, 0.114)));
  float grain = (cloud(grainUV * 240.0) - 0.5) * 0.04 + (fine - 0.5) * variation;
  return clamp(mix(sampled, tone, develop * (0.35 + broad * 0.32)) + develop * grain, 0.0, 1.0);
}

// Grow the same grain and tonal detail horizontally, for viewports wider than the print's own frame.
vec3 edgeTextureX(sampler2D sheet, vec2 uv, float lod) {
  float edge = step(0.5, uv.x);
  float direction = 1.0 - 2.0 * edge;
  float inward = (uv.x - edge) * direction;
  vec2 anchor = vec2(edge + direction * 0.016, uv.y);
  if (inward >= 0.024) return onPaper(textureLod(sheet, uv, lod));
  if (inward >= 0.0) {
    return onPaper(textureLod(sheet, mix(anchor, uv, smoothstep(0.0, 0.024, inward)), lod));
  }
  float distance = -inward;
  float develop = 1.0 - exp(-distance * 13.0);
  vec2 grainUV = vec2(uv.y, distance + edge * 2.37);
  float broad = cloud(grainUV * 7.0);
  float fine = cloud(grainUV * 36.0);
  float drift = (broad - 0.5) * 0.32 + (fine - 0.5) * 0.07;
  vec2 sampleUV = anchor + develop * vec2(direction * (0.018 + broad * 0.05), drift);
  vec3 sampled = onPaper(textureLod(sheet, sampleUV, mix(lod, 7.0, develop)));
  vec3 tone = onPaper(textureLod(sheet, vec2(anchor.x + direction * 0.036, 0.5), 9.0));
  float variation = 0.018 + 0.12 * (1.0 - dot(tone, vec3(0.299, 0.587, 0.114)));
  float grain = (cloud(grainUV * 240.0) - 0.5) * 0.022 + (fine - 0.5) * variation;
  return clamp(mix(sampled, tone, develop * (0.35 + broad * 0.32)) + develop * grain, 0.0, 1.0);
}

// Apply White Image Transitions 1: defocus the print edges into a shared white field.
// A viewport wider than the print's own frame extends the same grain sideways instead
// of cropping it, mirroring the vertical treatment used on taller screens.
vec3 printAt(sampler2D sheet, vec2 fit, vec2 point, float motion, float effect, float lod) {
  vec2 uv = (point - 0.5) / fit + 0.5;
  bool extendX = fit.x < fit.y;
  float side = extendX ? min(uv.y, 1.0 - uv.y) : min(uv.x, 1.0 - uv.x);
  float mist = effect * (1.0 - smoothstep(0.0, mix(0.09, 0.16, motion), max(side, 0.0)));
  vec3 ink = extendX
    ? edgeTextureX(sheet, uv, lod + mist * mix(2.0, 4.3, motion))
    : edgeTexture(sheet, uv, lod + mist * mix(2.0, 4.3, motion));
  return mix(ink, vec3(1.0), mist);
}

// acrossX and acrossY are how far the sampled point moves from this pixel to the next one.
float printLod(sampler2D sheet, vec2 fit, vec2 acrossX, vec2 acrossY) {
  vec2 pixels = vec2(textureSize(sheet, 0)) / fit;
  return log2(max(1.0, max(length(acrossX * pixels), length(acrossY * pixels))));
}

// A soft two-octave scan grain tied to the print, plus a separate animated film-grain
// layer laid over the top at a fixed 8% opacity so it reads as live, moving noise.
// amount scales both layers together - 1.0 is the paper's normal, always-present
// texture; during the loading blur it's eased down toward 0 so that phase reads
// as a clean, grain-free blur, then gradually restored as the artwork itself
// sharpens, so the grain reads as part of the print resolving, not a separate toggle.
vec3 applyGrain(vec3 base, vec2 uv, float amount) {
  float coarse = cloud(uv * 90.0) - 0.5;
  float fine = cloud(uv * 420.0) - 0.5;
  vec3 withGrain = clamp(base + (coarse * 0.018 + fine * 0.026) * amount, 0.0, 1.0);
  float loopedTime = mod(uTime, 1000.0);
  float animated = hash(gl_FragCoord.xy + vec2(loopedTime * 173.0, loopedTime * 251.0));
  return mix(withGrain, vec3(animated), 0.08 * amount);
}

vec3 paperLight(vec3 ink, float exposure) {
  float luminance = dot(ink, vec3(0.2126, 0.7152, 0.0722));
  float highlight = mix(0.56, 1.0, smoothstep(0.08, 0.85, luminance));
  return 1.0 - (1.0 - ink) * (1.0 - clamp(exposure * highlight, 0.0, 1.0));
}

// Keeps the debug readout's own yellow as part of the same printed surface instead
// of a flat rectangle laid over it: an organic, noise-broken edge lets the color
// bleed into the paper below rather than meeting it in a hard line, and its own
// strength rides the identical develop clock as the artwork's own reveal (0 at the
// very first frame, 1 once settled and forever after), so it arrives as one
// continuous transition instead of a separately animated layer.
vec3 applyYellowBand(vec3 base, vec2 uv, float strength, float barFrac) {
  if (barFrac <= 0.0 || strength <= 0.0) return base;
  float edgeNoise = cloud(uv * vec2(11.0, 17.0) + 4.0) - 0.5;
  // The feather itself scales with the band's own (real, DOM-measured) height - a
  // fixed-width feather would either swallow a thin band whole or barely dent a
  // tall one, so neither reads as this exact surface softly letting go of its edge.
  float featherSoft = barFrac * (0.5 + edgeNoise * 0.3);
  // Rides the same develop/settle clock as strength itself (0 at the very first
  // print, 1 once settled): the edge starts as soft as the rest of the loading
  // reveal, then draws itself in to a crisp line by the time everything else has
  // sharpened, instead of staying permanently soft or snapping to sharp in one step.
  float feather = mix(featherSoft, 0.0001, smoothstep(0.0, 1.0, strength));
  float bleed = smoothstep(0.0, feather, barFrac - uv.y);
  vec3 yellow = vec3(1.0, 0.8745, 0.1255); // #FFDF20, Tailwind 4 yellow-300
  return mix(base, yellow, clamp(bleed * strength, 0.0, 1.0));
}

// sweep: true for the cross-fade transition calls (point has been offset by the sweep).
// On a device with no horizontal compression (fit.x >= fit.y — it instead extends
// content vertically, e.g. a portrait/mobile viewport), there is no real edge on the X
// axis for the spatial gate below to protect: without compression, the sweep offset
// alone pushes distanceToEdge negative well before the temporal fade in frontWeight/
// backWeight has caught up, opening a gap with coverage from neither print — seen as a
// white vertical seam. Skip the spatial gate in exactly that case and let the temporal
// terms alone carry the fade; every other case (desktop's transitions, and the static
// per-image vignette used at rest on any device) is unchanged.
float paperEdge(vec2 point, vec2 fit, float width, float motion, float lean, bool sweep) {
  vec2 uv = (point - 0.5) / fit + 0.5;
  bool extendX = fit.x < fit.y;
  bool skipSpatialGate = sweep && !extendX;
  float distanceToEdge = extendX ? min(uv.y, 1.0 - uv.y) : min(uv.x, 1.0 - uv.x);
  if (!skipSpatialGate && distanceToEdge < 0.0) return 0.0;
  float radial = extendX
    ? length(vec2((uv.y - 0.5) * 0.82, (point.x - 0.5 - lean) * 0.72))
    : length(vec2((uv.x - 0.5 - lean) * 0.82, (point.y - 0.5) * 0.72));
  // A wider, gentler falloff than a tight ellipse avoids a hard-edged band where
  // the vignette crosses high-contrast print content (e.g. dark hair near the frame edge).
  float vignette = 1.0 - smoothstep(0.32, 0.9, radial);
  float edgeFactor = skipSpatialGate ? 1.0 : smoothstep(0.0, width, distanceToEdge);
  return mix(1.0, edgeFactor * vignette, motion);
}

float density(sampler2D sheet, vec2 point, vec2 fit) {
  vec2 source = (point - 0.5) / fit + 0.5;
  bool extendX = fit.x < fit.y;
  vec3 paper = extendX ? edgeTextureX(sheet, source, 6.0) : edgeTexture(sheet, source, 6.0);
  return 1.0 - dot(paper, vec3(0.2126, 0.7152, 0.0722));
}

// The loading state of the same print. Every tap goes through printAt, so the paper
// grown above and below the photo defocuses with it, and at focus 1 this is exactly
// printAt: there is no second image to hand over to.
vec3 developSample(sampler2D sheet, vec2 fit, vec2 point, float lod, float motion, float effect, float focus) {
  if (focus >= 0.999) return printAt(sheet, fit, point, motion, effect, lod);
  // Ink holds focus better than paper, which keeps EN30 legible from the first frame.
  float ink = density(sheet, point, fit);
  float radius = 0.055 * (1.0 - focus) * mix(1.0, 0.12, smoothstep(0.32, 0.72, ink));
  float tapLod = mix(lod, max(lod, 2.0), smoothstep(0.0, 0.008, radius));
  vec3 paper = printAt(sheet, fit, point, motion, effect, tapLod);
  if (radius >= 0.0004) {
    paper *= 2.0;
    const int taps = 12;
    for (int i = 0; i < taps; i++) {
      float angle = (float(i) / float(taps)) * 6.28318;
      float jitter = 0.55 + 0.45 * hash(vec2(float(i) * 3.1, 11.0));
      vec2 offset = vec2(cos(angle), sin(angle)) * radius * jitter;
      paper += printAt(sheet, fit, point + offset * fit, motion, effect, tapLod);
    }
    paper /= float(taps) + 2.0;
  }
  float resolving = smoothstep(0.0, 1.0, focus) * (1.0 - smoothstep(0.82, 1.0, focus));
  float g1 = cloud(vUv * 180.0) - 0.5;
  float g2 = cloud(vUv * 420.0 + 71.0) - 0.5;
  paper = clamp(paper + (g1 * 0.035 + g2 * 0.02) * resolving, 0.0, 1.0);
  return mix(vec3(1.0), paper, mix(max(uFloor, ink * 0.8), 1.0, focus));
}

// The page's 10% shade is applied here rather than by an element above the canvas, so
// the yellow can sit on top of it (and of the grain) and land on its exact color.
void finish(vec3 surface, float grainAmount) {
  vec3 shaded = applyGrain(surface, vUv, grainAmount) * 0.9;
  color = vec4(applyYellowBand(shaded, vUv, uDevelop, uBarFrac), 1.0);
}

// Keep the full reference effect at the sides, with a wide, gently eased protection zone around the type.
// A print narrower than the viewport (desktop) extends sideways instead of vertically;
// the guards below only switch on an axis that is actually being extended, so a
// viewport matching the print's own aspect behaves exactly as before.
float outerAt(vec2 p, out float horizontalExtension, out float verticalExtension) {
  float ticketHeight = mix(uFrontFit.y, uBackFit.y, uProgress);
  float ticketWidth = mix(uFrontFit.x, uBackFit.x, uProgress);
  verticalExtension = ticketHeight < 0.999 ? smoothstep(0.38, 0.56, abs(p.y) / ticketHeight) : 0.0;
  horizontalExtension = ticketWidth < 0.999 ? smoothstep(0.38, 0.56, abs(p.x) / ticketWidth) : 0.0;
  return max(smoothstep(0.25, 0.45, abs(p.x)), max(verticalExtension, horizontalExtension));
}

float lensAt(vec2 delta) {
  return exp(-dot(delta, delta) * 12.0);
}

// How dark the blurred prints are under a point; the distortion leans on it. The print
// that is not showing yet is skipped.
float inkAt(vec2 uv) {
  float ink = density(uFront, uv, uFrontFit);
  return uProgress > 0.0 ? mix(ink, density(uBack, uv, uBackFit), uProgress) : ink;
}

// Whether a point is on both photos themselves rather than on the paper grown around them.
bool onPhoto(vec2 uv) {
  vec2 a = abs(uv - 0.5) / uFrontFit;
  vec2 b = abs(uv - 0.5) / uBackFit;
  return max(a.y, b.y) < 0.47 && max(a.x, b.x) < 0.5 || max(a.x, b.x) < 0.47 && max(a.y, b.y) < 0.5;
}

// Where the distortion sends a point of the screen: onto the print that is leaving and onto
// the one arriving. At rest (progress 0) outgoing is simply the distorted point.
void warpAt(vec2 uv, float ink, out vec2 outgoing, out vec2 incoming) {
  float progress = uProgress;
  vec2 p = uv - 0.5;
  float horizontalExtension, verticalExtension;
  float warp = mix(0.06, 1.0, outerAt(p, horizontalExtension, verticalExtension));
  float travel = 4.0 * progress * (1.0 - progress);
  vec2 delta = uv - (vec2(uPointer.x, -uPointer.y) * 0.5 + 0.5);
  float lens = lensAt(delta);
  float interior = mix(4.0 * uv.x * (1.0 - uv.x), 0.65, horizontalExtension)
                  * mix(4.0 * uv.y * (1.0 - uv.y), 0.65, verticalExtension);
  float strength = travel * 0.85 + uPresence * 0.31 + uPull * 0.23 + abs(uTension) * 0.14;

  float edge = smoothstep(0.0, 0.52, abs(p.x));
  vec2 pinned = 1.0 - 4.0 * p * p;
  vec2 displacement = vec2(p.x * edge * 0.36, -p.y * edge * 0.64) * strength * pinned;
  displacement += interior * lens * uPresence * vec2(-delta.x * 0.16, -delta.y * (0.12 + ink * 0.35));
  displacement.y += interior * (ink - 0.25) * (travel * 0.14 + abs(uTension) * 0.055);
  displacement.x += interior * uTension * (0.046 + 0.024 * sin(uv.y * 5.2));
  vec2 q = uv + displacement * warp;

  // Two prints translate through the original curved matte; the viewport geometry never zooms.
  float sweep = 0.67;
  float bow = sin(p.y * 3.3 + ink * 1.7) * travel * 0.065 * warp;
  float vertical = 0.035 * travel * p.y * warp;
  outgoing = q + vec2(sweep * progress + bow, vertical);
  incoming = q - vec2(sweep * (1.0 - progress) - bow, vertical);
}

void main() {
  vUv = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize;
  float progress = uProgress;
  vec2 uv = vUv;
  vec2 stepX = vec2(1.0 / uSize.x, 0.0);
  vec2 stepY = vec2(0.0, 1.0 / uSize.y);
  float horizontalExtension, verticalExtension;
  float outer = outerAt(uv - 0.5, horizontalExtension, verticalExtension);
  float light = mix(0.14, 1.0, outer);
  if (progress == 0.0 && uPresence == 0.0 && uTension == 0.0 && uPull == 0.0) {
    vec3 ink = printAt(uFront, uFrontFit, uv, 0.0, light, printLod(uFront, uFrontFit, stepX, stepY));
    finish(ink, 1.0);
    return;
  }
  float travel = 4.0 * progress * (1.0 - progress);
  float lens = lensAt(uv - (vec2(uPointer.x, -uPointer.y) * 0.5 + 0.5));
  vec2 outgoing, incoming, outgoingX, incomingX, outgoingY, incomingY;
  // The grown paper is costly to read and has no detail to keep sharp, so there the
  // neighbouring pixels reuse this pixel's ink.
  float ink = inkAt(uv);
  bool detailed = onPhoto(uv);
  warpAt(uv, ink, outgoing, incoming);
  warpAt(uv + stepX, detailed ? inkAt(uv + stepX) : ink, outgoingX, incomingX);
  warpAt(uv + stepY, detailed ? inkAt(uv + stepY) : ink, outgoingY, incomingY);
  float frontLod = printLod(uFront, uFrontFit, outgoingX - outgoing, outgoingY - outgoing);
  float motion = clamp(travel * 0.94 + uPresence * 0.23 + uPull * 0.17 + abs(uTension) * 0.24, 0.0, 1.0);
  float margin = 0.025 + travel * 0.17 + abs(uTension) * 0.034;
  float pointerLight = lens * (0.08 * uPresence + 0.08 * uPull);

  // Regions come into focus at slightly different moments. That offset has to be gone by
  // the time uDevelop arrives, or the late regions would snap the rest of the way.
  float organic = cloud(uv * 3.1 + 11.0) - 0.5;
  float focus = clamp(uDevelop + organic * uSpread * (1.0 - smoothstep(0.6, 1.0, uDevelop)), 0.0, 1.0);
  float grainAmount = smoothstep(0.0, 1.0, focus);

  if (progress <= 0.0) {
    float coverage = mix(1.0, paperEdge(outgoing, uFrontFit, margin, motion, 0.0, false), light);
    vec3 paper = developSample(uFront, uFrontFit, outgoing, frontLod, motion, light, focus);
    finish(mix(vec3(1.0), paperLight(paper, pointerLight * light), coverage), grainAmount);
    return;
  }
  float frontWeight = paperEdge(outgoing, uFrontFit, margin, motion, -0.10 * travel, true)
                    * (1.0 - smoothstep(0.32, 1.0, progress));
  float backWeight = paperEdge(incoming, uBackFit, margin, motion, 0.10 * travel, true)
                   * smoothstep(0.0, 0.68, progress);
  float coverage = 1.0 - (1.0 - frontWeight) * (1.0 - backWeight);
  float whiteLift = (pointerLight + travel * (0.16 + 0.32 * (1.0 - coverage))) * light;
  // Autoplay or a swipe can start before loading ends, so both prints keep developing here.
  vec3 front = developSample(uFront, uFrontFit, outgoing, frontLod, motion, light, focus);
  // Below 4% weight its blur can't be seen, and skipping it halves the cost of the first
  // slide, which overlaps the end of loading.
  float backLod = printLod(uBack, uBackFit, incomingX - incoming, incomingY - incoming);
  vec3 back = developSample(uBack, uBackFit, incoming, backLod, motion, light, backWeight < 0.04 ? 1.0 : focus);
  float blend = backWeight / max(0.0001, frontWeight + backWeight);
  // At the center favor the stronger print instead of double-exposing its lettering, but
  // only where "outer" actually means the gentle side margins it was built for: a device
  // that extends sideways (desktop). "outer"'s abs(p.x) term has no such reference on a
  // device that instead extends vertically (mobile) - the photo fills the full width, so
  // that term stays near zero across almost the whole image, and its swap band (even a
  // wide one) still produces a vertical seam wherever the two prints' weights happen to
  // cross. Bypass the swap there and keep the natural double-exposure blend throughout.
  float ticketWidth = mix(uFrontFit.x, uBackFit.x, progress);
  float blendGate = ticketWidth < 0.999 ? outer : 1.0;
  blend = mix(smoothstep(0.42, 0.58, blend), blend, blendGate);
  vec3 image = mix(front, back, blend);
  float protectedCoverage = mix(min(1.0, (frontWeight + backWeight) * 8.0), coverage, light);
  finish(mix(vec3(1.0), paperLight(image, whiteLift), protectedCoverage), grainAmount);
}`

const driftDuration = 3.6
const artworkHold = 0.3
const resumeDelay = 4500
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
const wrap = (x: number, count: number) => ((x % count) + count) % count
const contain = (subject: number, container: number) =>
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
  // One triangle larger than the screen, so the geometry has no edge of its own inside it.
  const vertices = new Float32Array([-1, -1, 3, -1, -1, 3])

  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh)
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
  const point = gl.getAttribLocation(program, 'aPoint')
  gl.enableVertexAttribArray(point)
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0)
  const names = ['uPointer', 'uPresence', 'uTension', 'uPull', 'uFront', 'uBack', 'uFrontFit', 'uBackFit', 'uProgress', 'uTime', 'uDevelop', 'uFloor', 'uSpread', 'uPeak', 'uBase', 'uBarFrac', 'uSize'] as const
  const uniform = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])) as
    Record<typeof names[number], WebGLUniformLocation | null>
  gl.uniform1i(uniform.uFront, 0)
  gl.uniform1i(uniform.uBack, 1)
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
    draw(a: Texture, b: Texture, progress: number, width: number, height: number, x: number, y: number, hover: number, bend: number, pull: number, time: number, develop: number, floor: number, spread: number, peak: number, base: number, barFrac: number) {
      // Most modern phones report a devicePixelRatio of 3; capping at 2 rendered
      // the canvas at well under native resolution there, blurring fine print
      // detail (grain, small scratches) that stayed sharp on lower-DPR desktops.
      const dpr = Math.min(window.devicePixelRatio || 1, 3, 4096 / Math.max(width, height), viewport[0] / width, viewport[1] / height)
      const w = Math.max(1, Math.round(width * dpr))
      const h = Math.max(1, Math.round(height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(uniform.uSize, w, h)
      gl.uniform2f(uniform.uPointer, x, y)
      gl.uniform1f(uniform.uPresence, hover)
      gl.uniform1f(uniform.uTension, bend)
      gl.uniform1f(uniform.uPull, pull)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, a.handle)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, b.handle)
      gl.uniform2f(uniform.uFrontFit, ...contain(a.ratio, w / h))
      gl.uniform2f(uniform.uBackFit, ...contain(b.ratio, w / h))
      gl.uniform1f(uniform.uProgress, progress)
      gl.uniform1f(uniform.uTime, time)
      gl.uniform1f(uniform.uDevelop, develop)
      gl.uniform1f(uniform.uFloor, floor)
      gl.uniform1f(uniform.uSpread, spread)
      gl.uniform1f(uniform.uPeak, peak)
      gl.uniform1f(uniform.uBase, base)
      gl.uniform1f(uniform.uBarFrac, barFrac)
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 2)
    },
    dispose() {
      textures.forEach((texture) => gl.deleteTexture(texture))
      gl.deleteBuffer(mesh)
      gl.deleteProgram(program)
    },
  }
}

// An exposure pull: starts overexposed (no blur, no grain change) and gains contrast/density until full tone, almost no distortion - matches the 006.saga-pro.co reference.
const loadingTune = { floor: 0.06, spread: 0.18, peak: 0.1, base: 1, rate: 3.2 }

export function mountSurface(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  sources: readonly { src: string }[],
  onIndex: (index: number, automatic: boolean) => void,
  onRendering: (ready: boolean) => void,
  onPaused: (paused: boolean) => void,
) {
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const count = sources.length
  const images: HTMLImageElement[] = []
  const slots: (Texture | undefined)[] = Array(count)
  let renderer = createRenderer(canvas)
  let target = 0, position = 0, velocity = 0, index = 0
  let x = 0, y = 0, wantedX = 0, wantedY = 0
  let hover = 0, wantedHover = 0, pull = 0, bend = 0
  // The loading state is not a separate effect: it is a virtual, centered "touch" on the
  // same pointer-distortion path real hover already uses (uPresence), held at full
  // strength the moment the first print appears and letting go exactly like a hover
  // release - while, on that same timeline, the ink develops in through the print's own
  // density and grain (uDevelop). One settle clock drives both, so they always start and
  // finish together: 0 the moment the first print appears, eased to 1 once and held
  // there for good, after which the shader's own presence==0 fast path takes back over.
  let settle = 0
  // The debug coordinates readout's own real height in device-independent pixels,
  // reported by that component once mounted/resized - 0 until then, which the
  // shader treats as "no band to draw".
  let barHeightPx = 0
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
    // Also wait for the loading touch to let go: starting a drift mid-settle would cut the
    // release short instead of letting it finish, same as interrupting a real hover.
    const canDrift = !staticMode && !paused && !drag && !wheelTimer && now >= resumeAt && count > 1 && settle > 0.88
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
      const t = clamp((drift.elapsed - artworkHold) / driftDuration, 0, 1)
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
    const frontIndex = wrap(floor, count)
    const backIndex = wrap(floor + 1, count)
    const a = slots[frontIndex]
    const b = slots[backIndex]
    const first = a ?? b ?? slots.find(Boolean)
    const progress = !staticMode && a && b && count > 1 ? position - floor : 0
    if (renderer && first && width && height && (visible || a || images[wrap(floor, count)]?.complete)) {
      // Eases 0 -> 1 the moment there's a print to show (ease() itself snaps
      // straight to 1 in reduced-motion mode); stays at 1 forever after, so
      // this costs nothing once the loading touch has settled once.
      settle = ease(settle, 1, loadingTune.rate)
      // A slight distortion, not the full strength a real touch can reach: the artwork
      // itself must stay the clear, recognizable thing throughout, not a separate warp.
      const presence = Math.max(hover, (1 - settle) * loadingTune.peak)
      const barFrac = clamp(barHeightPx / height, 0, 1)
      renderer.draw(first, b ?? first, progress, width, height, x, y, presence, bend, pull, now / 1000, settle, loadingTune.floor, loadingTune.spread, loadingTune.peak, loadingTune.base, barFrac)
      if (!visible) onRendering(visible = true)
    }
    // Keep redrawing at rest (not only while something is moving) so the animated
    // film-grain overlay keeps playing; reduced-motion mode still freezes on a still frame.
    if (renderer && !staticMode) {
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
  function step(direction: number) {
    if (drag) return
    holdDrift()
    clearTimeout(wheelTimer)
    wheelTimer = 0
    choose(Math.round(target) + direction)
  }
  function togglePlayback() {
    if (drag || media.matches || !renderer) return
    paused = !paused
    onPaused(paused)
    drift = undefined
    resumeAt = 0
    clearTimeout(wheelTimer)
    wheelTimer = 0
    choose(Math.round(target))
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
    const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX)
    const page = document.scrollingElement
    if (vertical && page && page.scrollHeight > page.clientHeight) return
    event.preventDefault()
    holdDrift()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1
    const delta = vertical ? event.deltaY : event.deltaX
    if (!wheelTimer) wheelStart = Math.round(target)
    choose(target + clamp(delta * unit / 220, -0.78, 0.78))
    clearTimeout(wheelTimer)
    wheelTimer = window.setTimeout(snapWheel, 150)
  }
  function track(event: PointerEvent) {
    const box = stage.getBoundingClientRect()
    const sheetWidth = Math.max(1, width)
    const sheetHeight = Math.max(1, height)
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
        if (!event.repeat) togglePlayback()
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

  function dispose() {
    listeners.abort()
    observer.disconnect()
    cancelAnimationFrame(raf)
    clearTimeout(wheelTimer)
    clearTimeout(idleTimer)
    images.forEach((image) => { image.onload = null; image.onerror = null })
    renderer?.dispose()
  }
  function getTelemetry() {
    return { x, y, hover, bend, pull, velocity, position, settle }
  }

  function setBarHeight(px: number) {
    barHeightPx = Math.max(0, px)
    wake()
  }

  return { step, togglePlayback, dispose, getTelemetry, setBarHeight }
}
