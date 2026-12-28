import { useEffect, useRef, useState } from 'react'
import { mountSurface } from './surface'

const artwork = [
  { node: '559:179', file: '559-179.png', name: 'Layered portrait' },
  { node: '559:186', file: '19f3fbabd25b670b.png', name: 'Soft contrast' },
  { node: '559:187', file: '50b7c7d98c2c63a3.png', name: 'High contrast' },
  { node: '559:188', file: 'ec120f98f5af3156.png', name: 'Muted portrait' },
  { node: '559:190', file: '2e3fdd1582abf844.png', name: 'Plain ticket' },
].map((item) => ({ ...item, src: `${import.meta.env.BASE_URL}assets/${item.file}` }))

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

  return (
    <main
      ref={stage}
      tabIndex={0}
      aria-label="EN30 ticket artwork"
      aria-describedby="artwork-instructions"
      className="fixed inset-0 isolate touch-none cursor-grab select-none overflow-hidden bg-white outline-none active:cursor-grabbing focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-black"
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
          className="pointer-events-none absolute inset-0 size-full object-contain"
        />
      )}
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 block size-full ${rendering ? '' : 'invisible'}`}
      />
    </main>
  )
}
