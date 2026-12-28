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

function DebugOverlay() {
  const [info, setInfo] = useState('')
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const safeBottomProbe = useRef<HTMLDivElement>(null)

  // A visible crosshair that follows the actual finger/mouse position, with live
  // coordinates, so it's possible to see exactly where a touch lands relative to
  // the measured boundary instead of only reading numbers after the fact. Pointer
  // events alone can get redirected once the ticket stage captures the pointer
  // mid-drag, so also track raw touch events directly as a reliable fallback.
  useEffect(() => {
    const fromPointer = (event: PointerEvent) => setPointer({ x: event.clientX, y: event.clientY })
    const fromTouch = (event: TouchEvent) => {
      const touch = event.touches[0] ?? event.changedTouches[0]
      if (touch) setPointer({ x: touch.clientX, y: touch.clientY })
    }
    window.addEventListener('pointermove', fromPointer, { passive: true, capture: true })
    window.addEventListener('pointerdown', fromPointer, { passive: true, capture: true })
    window.addEventListener('touchstart', fromTouch, { passive: true, capture: true })
    window.addEventListener('touchmove', fromTouch, { passive: true, capture: true })
    return () => {
      window.removeEventListener('pointermove', fromPointer, true)
      window.removeEventListener('pointerdown', fromPointer, true)
      window.removeEventListener('touchstart', fromTouch, true)
      window.removeEventListener('touchmove', fromTouch, true)
    }
  }, [])

  useEffect(() => {
    const rect = (el: Element | null) => {
      if (!el) return 'n/a'
      const r = el.getBoundingClientRect()
      return `b${Math.round(r.bottom)}h${Math.round(r.height)}`
    }
    const update = () => {
      const safeBottom = safeBottomProbe.current?.getBoundingClientRect().height
      const root = document.getElementById('app-root')
      const footer = document.getElementById('app-footer')
      setInfo(
        `h:${window.innerHeight} scr:${window.screen.height} scrAvail:${window.screen.availHeight} safeB:${safeBottom ?? 'n/a'} ` +
        `html:${rect(document.documentElement)} root:${rect(root)} footer:${rect(footer)}`
      )
    }
    update()
    const id = window.setInterval(update, 500)
    window.visualViewport?.addEventListener('resize', update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update)
    return () => {
      clearInterval(id)
      window.visualViewport?.removeEventListener('resize', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
    }
  }, [])
  return (
    <>
      <div ref={safeBottomProbe} aria-hidden="true" className="pointer-events-none fixed bottom-0 left-0 w-px opacity-0" style={{ height: 'env(safe-area-inset-bottom)' }} />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 overflow-hidden text-nowrap bg-yellow-300 px-1 font-mono text-[9px] leading-[14px] text-black"
      >
        {info}
      </div>
      {pointer && (
        <>
          <div aria-hidden="true" className="pointer-events-none fixed z-50 inset-x-0 h-px bg-red-600" style={{ top: pointer.y }} />
          <div aria-hidden="true" className="pointer-events-none fixed z-50 inset-y-0 w-px bg-red-600" style={{ left: pointer.x }} />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-50"
            style={{ left: pointer.x, top: pointer.y, transform: 'translate(-50%, -50%)' }}
          >
            <div className="text-center text-base leading-none text-red-600">+</div>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed z-50 whitespace-nowrap rounded bg-black/70 px-1 font-mono text-[9px] leading-tight text-white"
            style={{
              left: Math.min(pointer.x + 8, window.innerWidth - 70),
              top: Math.min(pointer.y + 8, window.innerHeight - 16),
            }}
          >
            {Math.round(pointer.x)}, {Math.round(pointer.y)}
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

function EventOverlay() {
  const [logoFailed, setLogoFailed] = useState(false)
  const [storyOpen, setStoryOpen] = useState(false)
  const story = useRef<HTMLElement>(null)
  const storyBlur = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const text = story.current
    const blur = storyBlur.current
    if (!storyOpen || !text || !blur) return

    const alignBlur = () => {
      const { left, top, width, height } = text.getBoundingClientRect()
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
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-[0.65em] pr-[max(clamp(14px,5vw,32px),env(safe-area-inset-right))] pl-[max(clamp(14px,5vw,32px),env(safe-area-inset-left))] pt-[max(clamp(14px,5vw,32px),env(safe-area-inset-top))] font-mono text-[clamp(9px,2.45vw,12px)] leading-[0.98] font-normal tracking-[-0.025em] text-white uppercase mix-blend-difference">
      {storyOpen ? (
        <section ref={story} id="ticket-story" aria-label="Ticket design story" className="col-span-2 col-start-1 row-start-1 min-w-0">
          <p className="before:float-right before:h-[1lh] before:w-13 before:content-['']">My phone was stolen. I spent half the year in Spanish banks. One of them handed me a ticket numbered EN32.</p>
          <p>I corrected the number.</p>
          <p>Apparently, it&apos;s finally my turn.</p>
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
              className={`absolute top-0 block h-auto ${slot}`}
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
            className="pointer-events-auto relative inline-block min-w-11 underline decoration-1 underline-offset-1 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-[''] hover:decoration-2"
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
        className="pointer-events-auto relative col-start-2 row-start-1 min-w-11 self-start justify-self-end text-right whitespace-nowrap uppercase underline-offset-2 after:absolute after:inset-x-0 after:top-0 after:h-11 after:content-[''] hover:underline"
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
  const surface = useRef<ReturnType<typeof mountSurface> | null>(null)
  const [viewportHeight, setViewportHeight] = useState<number | null>(null)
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

  // Safari only recalculates its toolbar / dvh metrics in response to an actual
  // scroll gesture. This page has no scrollable content of its own (dragging the
  // artwork doesn't scroll the page), so that gesture never naturally happens and
  // Safari's chrome can stay expanded indefinitely. Create a 1px scrollable nudge
  // once on mount so it settles on the currently-visible height immediately.
  useEffect(() => {
    const original = document.body.style.height
    document.body.style.height = `${window.innerHeight + 1}px`
    window.scrollTo(0, 1)
    requestAnimationFrame(() => {
      window.scrollTo(0, 0)
      document.body.style.height = original
    })
  }, [])
  const [rendering, setRendering] = useState(false)
  const [paused, setPaused] = useState(false)
  const [failed, setFailed] = useState<ReadonlySet<number>>(() => new Set())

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

  const fallback = [index, ...artwork.keys()].find((i) => !failed.has(i))
  const current = artwork[fallback ?? index]

  return (<div
    id="app-root"
    className="relative isolate h-dvh w-full bg-white"
    style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
  >
    <DebugOverlay />
    <EventOverlay />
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
          className="pointer-events-none absolute inset-0 size-full object-contain"
        />
      ) : <p className="absolute inset-0 grid place-items-center p-4 text-center font-mono text-sm">The ticket artwork couldn’t load.</p>}
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 block size-full ${rendering ? '' : 'invisible'}`}
      />
    </main>
    <footer id="app-footer" aria-label="Artwork controls" className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-center gap-x-1 pr-[max(12px,env(safe-area-inset-right))] pl-[max(12px,env(safe-area-inset-left))] pb-[max(12px,env(safe-area-inset-bottom))] font-mono text-[clamp(9px,2.45vw,12px)] leading-[0.98] tracking-[-0.025em] text-white uppercase mix-blend-difference">
      {artworkSteps.map(({ direction, label, icon }) => (
        <button
          key={direction}
          type="button"
          aria-label={`${label} artwork`}
          aria-controls="ticket-artwork"
          onClick={() => surface.current?.step(direction)}
          className={`pointer-events-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-0.5 px-1 uppercase underline-offset-4 hover:underline ${direction < 0 ? 'order-first' : 'order-last'}`}
        >
          {direction < 0 && <span aria-hidden="true">{icon}</span>}
          {label}
          {direction > 0 && <span aria-hidden="true">{icon}</span>}
        </button>
      ))}
      <span aria-label={`Artwork ${index + 1} of ${artwork.length}`} className="whitespace-nowrap tabular-nums">{index + 1}/{artwork.length}</span>
      {rendering && (
        <button type="button" onClick={() => surface.current?.togglePlayback()} aria-controls="ticket-artwork" className="pointer-events-auto min-h-11 min-w-11 px-1 uppercase underline-offset-4 hover:underline motion-reduce:hidden">
          {paused ? 'Play' : 'Pause'}
        </button>
      )}
    </footer>
  </div>
  )
}
