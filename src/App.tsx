import { useEffect, useRef, useState } from 'react'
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

function EventOverlay() {
  const [logoFailed, setLogoFailed] = useState(false)
  return (
    <header className="pointer-events-none relative z-10 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-[clamp(12px,3.5vw,40px)] pt-[max(clamp(12px,3.5vw,40px),env(safe-area-inset-top))] pb-2 text-black [@media(min-width:640px)_and_(min-height:600px)]:absolute [@media(min-width:640px)_and_(min-height:600px)]:inset-x-0 [@media(min-width:640px)_and_(min-height:600px)]:top-0">
      <div className="w-fit max-w-full bg-white px-1.5 py-1 font-mono text-sm leading-[1.12] tracking-[-0.035em] uppercase">
        <time dateTime="2027-01-03T20:00">03/01/2027&nbsp; 20:00</time>
        <div>
          <a
            href="https://www.google.com/maps/search/?api=1&amp;query=BACKYARD"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="BACKYARD — search Google Maps (opens in a new tab)"
            className="pointer-events-auto relative inline-block underline decoration-1 underline-offset-2 after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:min-w-11 after:-translate-y-1/2 after:content-[''] hover:bg-black hover:text-white focus-visible:outline-black"
          >
            BACKYARD
          </a>
        </div>
        <p>PLEASE LET ME KNOW IF YOU CAN&apos;T MAKE IT.</p>
      </div>
      <div className="mt-1 w-[clamp(54px,10vw,92px)]" data-node-id="591:669">
        <div role="img" aria-label="EAH logo" className="relative aspect-[1024/354] [filter:drop-shadow(0_0_0.7px_#222)_drop-shadow(0_1px_1px_#222b)]">
          {logoFailed ? (
            <span aria-hidden="true" className="absolute inset-0 grid place-items-center font-mono text-xs text-white">EAH</span>
          ) : logoParts.map(({ file, node, slot }) => (
            <img
              key={node}
              data-node-id={node}
              src={`${import.meta.env.BASE_URL}assets/${file}`}
              alt=""
              draggable={false}
              className={`absolute top-[1.3%] block h-auto ${slot}`}
              onError={() => setLogoFailed(true)}
            />
          ))}
        </div>
      </div>
    </header>
  )
}

export default function App() {
  const stage = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [index, setIndex] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const [rendering, setRendering] = useState(false)
  const [failed, setFailed] = useState<ReadonlySet<number>>(() => new Set())

  useEffect(() => {
    if (stage.current && canvas.current) {
      return mountSurface(stage.current, canvas.current, artwork, (next, automatic) => {
        setIndex(next)
        if (!automatic) setAnnouncement(artwork[next].name)
      }, setRendering)
    }
  }, [])

  const fallback = [index, ...artwork.keys()].find((i) => !failed.has(i))
  const current = artwork[fallback ?? index]

  return (<div className="relative grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-white">
    <EventOverlay />
    <main
      ref={stage}
      tabIndex={0}
      aria-label="EN30 ticket artwork"
      aria-describedby="artwork-instructions"
      className="relative isolate min-h-0 min-w-0 touch-none cursor-grab select-none overflow-hidden bg-white outline-none active:cursor-grabbing focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-black [@media(min-width:640px)_and_(min-height:600px)]:absolute [@media(min-width:640px)_and_(min-height:600px)]:inset-0"
    >
      <p id="artwork-instructions" className="sr-only">
        BBVA. Su juventud ha caducado. EN30 Sin Retorno. 03/01/2027, 20:00:00.
        Drag, scroll, or use the arrow keys to change the composition. Press Space to pause or resume automatic motion.
      </p>
      <p className="sr-only" aria-live="polite">{announcement}</p>
      {fallback !== undefined && (
        <img
          key={current.node}
          data-node-id={current.node}
          src={current.src}
          alt=""
          draggable={false}
          fetchPriority={index === 0 ? 'high' : 'auto'}
          onError={() => setFailed((previous) => new Set(previous).add(fallback))}
          className="pointer-events-none absolute inset-x-0 top-0 h-auto w-full [mask-image:linear-gradient(to_bottom,black_72%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_bottom,black_72%,transparent_100%)]"
        />
      )}
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 block size-full ${rendering ? '' : 'invisible'}`}
      />
    </main>
  </div>
  )
}
