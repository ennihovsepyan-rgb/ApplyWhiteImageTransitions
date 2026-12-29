import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// Safari only recalculates its toolbar / dvh metrics in response to an actual
// scroll gesture, and this page has no scrollable content of its own to produce
// one naturally. Nudge it here, before the app's first paint, rather than in a
// post-mount effect: done after mount, the forced scroll visibly disturbed the
// already-painted UI (briefly hiding fixed-position elements, snapping the
// stage to a new size once the real viewport height arrived). Done here, the
// nudge and its revert both land before React's first commit is painted, so
// the first frame the user ever sees already reflects the settled viewport.
const original = document.body.style.height
document.body.style.height = `${window.innerHeight + 1}px`
window.scrollTo(0, 1)
requestAnimationFrame(() => {
  window.scrollTo(0, 0)
  document.body.style.height = original
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
