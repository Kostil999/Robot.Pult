import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/golos-text'
import '@fontsource-variable/jetbrains-mono'
import './styles.css'
import { App } from './ui/App'
import { registerSW } from 'virtual:pwa-register'

// Updates: check on start, every 30 minutes and whenever the app comes back to the screen,
// and reload by itself as soon as a new version is installed.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() { updateSW(true) },
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}) }
    setInterval(check, 30 * 60 * 1000)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
  }
})

// iOS Safari ignores user-scalable=no, so page zoom is blocked here.
// The pendant (multitouch: Deadman + jog key) and the robot scene (own pinch zoom) handle their touches themselves.
const own = (e: Event) => e.target instanceof Element && Boolean(e.target.closest('[data-touch="own"]'))
const block = (e: Event) => { if (!own(e)) e.preventDefault() }
document.addEventListener('gesturestart', block, { passive: false })
document.addEventListener('gesturechange', block, { passive: false })
document.addEventListener('gestureend', block, { passive: false })
document.addEventListener('touchstart', e => { if (e.touches.length > 1 && !own(e)) e.preventDefault() }, { passive: false })
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !own(e)) e.preventDefault() }, { passive: false })
let lastTouchEnd = 0
document.addEventListener('touchend', e => {
  const now = Date.now()
  if (now - lastTouchEnd < 300 && !own(e) && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) e.preventDefault()
  lastTouchEnd = now
}, { passive: false })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
