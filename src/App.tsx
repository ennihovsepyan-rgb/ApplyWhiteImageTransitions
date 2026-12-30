import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { mountSurface } from './surface'

const artwork = [
  { node: '559:179', file: '559-179.png', name: 'Layered portrait' },
  { node: '559:186', file: '19f3fbabd25b670b.png', name: 'Soft contrast' },
  { node: '559:187', file: '50b7c7d98c2c63a3.png', name: 'High contrast' },
  { node: '559:188', file: 'ec120f98f5af3156.png', name: 'Muted portrait' },
  { node: '559:190', file: '2e3fdd1582abf844.png', name: 'Plain ticket' },
].map((item) => ({ ...item, src: `${import.meta.env.BASE_URL}assets/${item.file}` }))

const logoParts = [
  { file: 'a960ffb660223b90.svg', node: '591:673', slot: 'left-0 w-[26.05%]' },
  { file: 'b27f0bc41a663e3d.svg', node: '591:682', slot: 'left-[36.98%] w-[26.03%]' },
  { file: '3d6deb59fd1aab22.svg', node: '591:678', slot: 'right-0 w-[26.06%]' },
]

function DebugOverlay({ surfaceRef }: { surfaceRef: React.RefObject<ReturnType<typeof mountSurface> | null> }) {
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const [line, setLine] = useState('')
  const [barHeight, setBarHeight] = useState(0)
  const bar = useRef<HTMLDivElement>(null)
  const last = useRef<{ x: number; y: number; t: number } | null>(null)
  const velocity = useRef({ vx: 0, vy: 0 })

  // A visible crosshair that follows the actual finger/mouse position, with live
  // coordinates, so it's possible to see exactly where a touch lands relative to
  // the measured boundary instead of only reading numbers after the fact. Pointer
  // events alone can get redirected once the ticket stage captures the pointer
  // mid-drag, so also track raw touch events directly as a reliable fallback.
  // Real velocity (VX/VY) is derived from the actual elapsed time and distance
  // between consecutive samples, never fabricated.
  useEffect(() => {
    // Only show the crosshair while a finger/button is actually down on the
    // animated stage itself — never on idle hover, never over header/footer UI,
    // never during automatic drift — and hide it the instant it's released.
    const onStage = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest('#ticket-artwork'))
    const down = { active: false }
    const hide = () => {
      down.active = false
      last.current = null
      velocity.current = { vx: 0, vy: 0 }
      setPointer(null)
    }
    const sample = (x: number, y: number) => {
      const t = performance.now()
      const prev = last.current
      if (prev) {
        const dt = Math.max(1, t - prev.t) / 1000
        velocity.current = { vx: (x - prev.x) / dt, vy: (y - prev.y) / dt }
      }
      last.current = { x, y, t }
      setPointer({ x, y })
    }
    const start = (x: number, y: number, target: EventTarget | null) => {
      if (!onStage(target)) return
      down.active = true
      sample(x, y)
    }
    const move = (x: number, y: number) => {
      if (down.active) sample(x, y)
    }
    const pointerDown = (event: PointerEvent) => start(event.clientX, event.clientY, event.target)
    const pointerMove = (event: PointerEvent) => move(event.clientX, event.clientY)
    const touchStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (touch) start(touch.clientX, touch.clientY, event.target)
    }
    const touchMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (touch) move(touch.clientX, touch.clientY)
    }
    // A trackpad/wheel gesture over the stage drives the background the same way a
    // drag does (see surface.ts's own wheel handler), so show the same crosshair for
    // it, and hide it once the gesture stops producing wheel events.
    let wheelIdle = 0
    const wheel = (event: WheelEvent) => {
      if (!onStage(event.target)) return
      down.active = true
      sample(event.clientX, event.clientY)
      window.clearTimeout(wheelIdle)
      wheelIdle = window.setTimeout(hide, 150)
    }
    window.addEventListener('pointerdown', pointerDown, { passive: true, capture: true })
    window.addEventListener('pointermove', pointerMove, { passive: true, capture: true })
    window.addEventListener('touchstart', touchStart, { passive: true, capture: true })
    window.addEventListener('touchmove', touchMove, { passive: true, capture: true })
    window.addEventListener('wheel', wheel, { passive: true, capture: true })
    window.addEventListener('pointerup', hide, { passive: true, capture: true })
    window.addEventListener('pointercancel', hide, { passive: true, capture: true })
    window.addEventListener('touchend', hide, { passive: true, capture: true })
    window.addEventListener('touchcancel', hide, { passive: true, capture: true })
    return () => {
      window.removeEventListener('pointerdown', pointerDown, true)
      window.removeEventListener('pointermove', pointerMove, true)
      window.removeEventListener('touchstart', touchStart, true)
      window.removeEventListener('touchmove', touchMove, true)
      window.removeEventListener('wheel', wheel, true)
      window.removeEventListener('pointerup', hide, true)
      window.removeEventListener('pointercancel', hide, true)
      window.removeEventListener('touchend', hide, true)
      window.removeEventListener('touchcancel', hide, true)
      window.clearTimeout(wheelIdle)
    }
  }, [])

  useEffect(() => {
    if (!bar.current) return
    const update = () => {
      const height = bar.current?.getBoundingClientRect().height ?? 0
      setBarHeight(height)
      surfaceRef.current?.setBarHeight(height)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(bar.current)
    return () => observer.disconnect()
  }, [surfaceRef])

  // Pull the shader's own live interaction state (the same values driving the
  // on-screen warp/tilt right now) for Z/rotation, so none of it is invented.
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = surfaceRef.current?.getTelemetry()
      const p = last.current
      const { vx, vy } = velocity.current
      // Re-report on every tick rather than relying solely on the resize observer
      // below: that observer's own first callback can fire before surfaceRef.current
      // exists yet (child effects run before the parent's own mountSurface call),
      // silently dropping the one report that would have mattered.
      surfaceRef.current?.setBarHeight(bar.current?.getBoundingClientRect().height ?? 0)
      setLine(
        `X:${p ? Math.round(p.x) : '-'} Y:${p ? Math.round(p.y) : '-'} ` +
        `Z:${t ? Math.round(t.hover * 100) : 0} ` +
        `RX:${t ? Math.round(t.y * 90) : 0} RY:${t ? Math.round(t.x * 90) : 0} RZ:${t ? Math.round(t.bend * 90) : 0} ` +
        `VX:${Math.round(vx / 20)} VY:${Math.round(vy / 20)}`
      )
    }, 80)
    return () => clearInterval(id)
  }, [surfaceRef])

  return (
    <>
      <div
        ref={bar}
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 overflow-hidden whitespace-nowrap px-1 lg:px-4 font-mono text-[9px] leading-[14px] text-black"
      >
        {line}
      </div>
      {pointer && (
        <>
          <div aria-hidden="true" className="pointer-events-none fixed z-50 inset-x-0 h-px bg-black/25" style={{ top: pointer.y }} />
          <div aria-hidden="true" className="pointer-events-none fixed z-50 w-px bg-black/25" style={{ left: pointer.x, top: barHeight, bottom: 0 }} />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-50 h-9 w-9 -translate-x-1/2 -translate-y-1/2"
            style={{ left: pointer.x, top: pointer.y }}
          >
            {/* A true 0.8px-line mark, not a font glyph: a "+" character keeps a visible
                minimum stroke from the font's own hinting even at its lightest weight. */}
            <div className="absolute inset-x-0 top-1/2 h-[0.8px] -translate-y-1/2 bg-black/70" />
            <div className="absolute inset-y-0 left-1/2 w-[0.8px] -translate-x-1/2 bg-black/70" />
          </div>
        </>
      )}
    </>
  )
}

const artworkSteps = [
  { direction: -1, label: 'Previous', icon: '←' },
  { direction: 1, label: 'Next', icon: '→' },
] as const

// Set from the first paint so the text never flashes sharp before its fade starts.
const unrevealed = { filter: 'blur(6px)', opacity: 0.2 }

function EventOverlay({ headerRef }: { headerRef: React.RefObject<HTMLElement | null> }) {
  const [logoFailed, setLogoFailed] = useState(false)
  // The logo is 3 separate SVG files; each pops in the instant its own request
  // finishes, so showing them as they arrive reads as the logo loading in broken
  // pieces. Keep them all invisible (already fetching) until every part is in,
  // then reveal the whole mark at once — no spinner, no fade, just one less step.
  const [logoLoaded, setLogoLoaded] = useState<ReadonlySet<string>>(() => new Set())
  const [storyOpen, setStoryOpen] = useState(false)
  const story = useRef<HTMLElement>(null)
  const storyBlur = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const text = story.current
    const blur = storyBlur.current
    if (!storyOpen || !text || !blur) return

    const alignBlur = () => {
      // Cover the whole header overlay, not just the story text's own box — a
      // box fit tightly to the text left a sharp, unblurred seam around it.
      const { left, top, width, height } = (text.parentElement ?? text).getBoundingClientRect()
      Object.assign(blur.style, {
        left: `${Math.max(0, left - 24)}px`,
        top: `${Math.max(0, top - 16)}px`,
        right: `${Math.max(0, document.documentElement.clientWidth - left - width - 24)}px`,
        bottom: `${Math.max(0, document.documentElement.clientHeight - top - height - 16)}px`,
      })
    }
    alignBlur()
    const observer = new ResizeObserver(alignBlur)
    observer.observe(text)
    if (text.parentElement) observer.observe(text.parentElement)
    window.addEventListener('resize', alignBlur)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', alignBlur)
    }
  }, [storyOpen])

  return (
    <>
    {storyOpen && (
      <div
        ref={storyBlur}
        aria-hidden="true"
        className="pointer-events-none absolute z-10 backdrop-blur-md [mask-composite:intersect] [mask-image:linear-gradient(to_right,transparent,black_24px,black_calc(100%_-_24px),transparent),linear-gradient(to_bottom,transparent,black_16px,black_calc(100%_-_16px),transparent)]"
      />
    )}
    <header ref={headerRef} style={unrevealed} className="pointer-events-none absolute inset-x-0 top-0 z-20 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-[0.65em] pr-[max(4px,env(safe-area-inset-right))] pl-[max(4px,env(safe-area-inset-left))] pt-[max(clamp(14px,5vw,32px),env(safe-area-inset-top))] lg:pt-[32px] lg:pr-4 lg:pl-4 lg:pb-0 font-mono text-[clamp(9px,2.45vw,12px)] leading-[0.98] font-normal tracking-[-0.025em] text-white uppercase mix-blend-difference">
      {storyOpen ? (
        <section ref={story} id="ticket-story" aria-label="Ticket design story" className="col-span-2 col-start-1 row-start-1 min-w-0">
          <p className="before:float-right before:h-[1lh] before:w-13 before:content-['']">My phone was stolen. I spent half the year in Spanish banks. One of them handed me a ticket numbered EN30.</p>
          <p>I took it as a sign.</p>
        </section>
      ) : (
      <>
      <div role="img" aria-label="EAH logo" data-node-id="591:669" className="relative col-start-1 row-start-1 aspect-[1846/620.365] h-[calc(2lh+1cap)] -translate-y-[0.04em]">
          {logoFailed ? (
            <span aria-hidden="true">EAH</span>
          ) : logoParts.map(({ file, node, slot }) => (
            <img
              key={node}
              data-node-id={node}
              src={`${import.meta.env.BASE_URL}assets/${file}`}
              alt=""
              draggable={false}
              className={`absolute top-0 block h-auto ${slot} ${logoLoaded.size === logoParts.length ? '' : 'invisible'}`}
              onLoad={() => setLogoLoaded((previous) => (previous.has(node) ? previous : new Set(previous).add(node)))}
              onError={() => setLogoFailed(true)}
            />
          ))}
      </div>
      <div className="col-start-2 row-start-1 min-w-0">
        <p className="pr-[14ch]">[EN30] <time dateTime="2027-01-03T20:00">03/01/2027 — 20:00</time></p>
        <p>
          LOCATION:{' '}
          <a
            href="https://www.google.com/maps/search/?api=1&amp;query=BACKYARD"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="BACKYARD — search Google Maps (opens in a new tab)"
            className="pointer-events-auto isolate relative inline-block min-w-11 underline decoration-1 underline-offset-1 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] hover:decoration-2"
          >
            BACKYARD
          </a>
        </p>
        <p>PLEASE RSVP IF YOU CAN&apos;T MAKE IT.</p>
      </div>
      </>
      )}
      <button
        type="button"
        aria-expanded={storyOpen}
        aria-controls={storyOpen ? 'ticket-story' : undefined}
        onClick={() => setStoryOpen((open) => !open)}
        className="pointer-events-auto isolate relative col-start-2 row-start-1 min-w-11 self-start justify-self-end text-right whitespace-nowrap uppercase underline-offset-2 after:absolute after:inset-x-0 after:top-0 after:h-11 after:content-[''] hover:underline"
      >
        {storyOpen ? '[CLOSE]' : '[TICKET DSGN]'}
      </button>
    </header>
    </>
  )
}

export default function App() {
  const stage = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const header = useRef<HTMLElement>(null)
  const footer = useRef<HTMLElement>(null)
  const surface = useRef<ReturnType<typeof mountSurface> | null>(null)
  const [viewportHeight, setViewportHeight] = useState<number | null>(
    () => window.visualViewport?.height ?? window.innerHeight,
  )
  const [index, setIndex] = useState(0)
  const [announcement, setAnnouncement] = useState('')

  // With viewport-fit=cover the page can draw under Safari's own chrome, but `100dvh`
  // still doesn't reliably shrink to exclude the bottom toolbar while it's showing.
  // Track the real visible height directly and keep it in sync as the toolbar
  // collapses or reappears, so the page never extends past what toolbar leaves visible.
  useEffect(() => {
    const update = () => setViewportHeight(window.visualViewport?.height ?? window.innerHeight)
    update()
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])

  const [rendering, setRendering] = useState(false)
  const [paused, setPaused] = useState(false)
  const [failed, setFailed] = useState<ReadonlySet<number>>(() => new Set())
  // The plain <img> below is a real fallback for when WebGL genuinely can't render
  // (or is still fetching its own copy of the same source), not a layer meant to be
  // seen in the ordinary case - showing it immediately would flash the raw,
  // un-effected ticket every load, before the canvas has a chance to take over with
  // the intended look already applied. The canvas is normally ready well under this
  // delay, so in the common case this fallback is never shown at all; it only
  // surfaces if loading is genuinely slow or has failed, which is exactly when a
  // fallback should appear.
  const [canShowFallbackImg, setCanShowFallbackImg] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setCanShowFallbackImg(true), 700)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (stage.current && canvas.current) {
      const controls = mountSurface(stage.current, canvas.current, artwork, (next, automatic) => {
        setIndex(next)
        if (!automatic) setAnnouncement(artwork[next].name)
      }, setRendering, setPaused)
      surface.current = controls
      return () => {
        surface.current = null
        controls.dispose()
      }
    }
  }, [])

  // The header and footer come into focus on the artwork's own loading clock. If there is
  // still no artwork after 700ms (slow network, no WebGL) they stop waiting for it: the
  // date and location have to be readable either way.
  useEffect(() => {
    const start = performance.now()
    let frame = 0, last = start, shown = 0
    const tick = (now: number) => {
      const settle = surface.current?.getTelemetry().settle ?? 0
      if (now - start > 700) shown += (1 - shown) * (1 - Math.exp(-3.2 * Math.max(0, now - last) / 1000))
      last = now
      shown = Math.max(shown, settle)
      const done = shown > 0.999
      for (const element of [header.current, footer.current]) {
        if (!element) continue
        element.style.filter = done ? '' : `blur(${(1 - shown) * 6}px)`
        element.style.opacity = done ? '' : `${0.2 + shown * 0.8}`
      }
      if (!done) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  const fallback = [index, ...artwork.keys()].find((i) => !failed.has(i))
  const current = artwork[fallback ?? index]

  return (<div
    id="app-root"
    className="relative isolate h-dvh w-full bg-white"
    style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
  >
    <DebugOverlay surfaceRef={surface} />
    <EventOverlay headerRef={header} />
    <main
      id="ticket-artwork"
      ref={stage}
      tabIndex={0}
      aria-label="EN30 ticket artwork"
      aria-describedby="artwork-instructions"
      className="absolute inset-0 touch-pinch-zoom cursor-grab select-none overflow-hidden outline-none active:cursor-grabbing focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-black"
    >
      <p id="artwork-instructions" className="sr-only">
        BBVA. Su juventud ha caducado. EN30 Sin Retorno. 03/01/2027, 20:00:00.
        Swipe, drag, scroll, or use the arrow keys to change the composition. Press Space to pause or resume automatic motion.
      </p>
      <p className="sr-only" aria-live="polite">{announcement}</p>
      {fallback !== undefined ? (
        <img
          key={current.node}
          data-node-id={current.node}
          src={current.src}
          alt=""
          draggable={false}
          fetchPriority={index === 0 ? 'high' : 'auto'}
          onError={() => setFailed((previous) => new Set(previous).add(fallback))}
          className={`pointer-events-none absolute inset-0 size-full object-contain ${rendering || !canShowFallbackImg ? 'invisible' : ''}`}
        />
      ) : <p className="absolute inset-0 grid place-items-center p-4 text-center font-mono text-sm">The ticket artwork couldn’t load.</p>}
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 block size-full ${rendering ? '' : 'invisible'}`}
      />
      {!rendering && <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black/10" />}
    </main>
    <footer ref={footer} style={unrevealed} id="app-footer" aria-label="Artwork controls" className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-end justify-between gap-x-1 pr-[max(0px,env(safe-area-inset-right))] pl-[max(0px,env(safe-area-inset-left))] pb-[max(4px,env(safe-area-inset-bottom))] lg:pb-[17px] lg:pr-[12px] lg:pl-[12px] lg:pt-0 font-mono text-[clamp(9px,2.45vw,12px)] leading-[0.98] tracking-[-0.025em] text-white uppercase mix-blend-difference">
      {artworkSteps.filter(({ direction }) => direction < 0).map(({ direction, label, icon }) => (
        <button
          key={direction}
          type="button"
          aria-label={`${label} artwork`}
          aria-controls="ticket-artwork"
          onClick={() => surface.current?.step(direction)}
          className="pointer-events-auto isolate inline-flex min-h-11 min-w-11 items-end justify-center gap-0.5 px-1 uppercase underline-offset-4 hover:underline"
        >
          <span aria-hidden="true">{icon}</span>
          {label}
        </button>
      ))}
      <div className="flex items-end gap-x-1">
        <span aria-label={`Artwork ${index + 1} of ${artwork.length}`} className="whitespace-nowrap tabular-nums">{index + 1}/{artwork.length}</span>
        {rendering && (
          <button type="button" onClick={() => surface.current?.togglePlayback()} aria-controls="ticket-artwork" className="pointer-events-auto isolate inline-flex min-h-11 min-w-11 items-end justify-center px-1 uppercase underline-offset-4 hover:underline motion-reduce:hidden">
            {paused ? 'Play' : 'Pause'}
          </button>
        )}
      </div>
      {artworkSteps.filter(({ direction }) => direction > 0).map(({ direction, label, icon }) => (
        <button
          key={direction}
          type="button"
          aria-label={`${label} artwork`}
          aria-controls="ticket-artwork"
          onClick={() => surface.current?.step(direction)}
          className="pointer-events-auto isolate inline-flex min-h-11 min-w-11 items-end justify-center gap-0.5 px-1 uppercase underline-offset-4 hover:underline"
        >
          {label}
          <span aria-hidden="true">{icon}</span>
        </button>
      ))}
    </footer>
  </div>
  )
}
