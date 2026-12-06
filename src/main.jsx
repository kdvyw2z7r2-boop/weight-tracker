import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.jsx'
import { ToastProvider } from './components/Toast.jsx'

registerSW({ immediate: true })

// Pas de zoom : iOS ignore user-scalable=no, on bloque donc le pincement (gesture*) et le double-tap.
const preventDefault = (event) => event.preventDefault()
document.addEventListener('gesturestart', preventDefault, { passive: false })
document.addEventListener('gesturechange', preventDefault, { passive: false })
document.addEventListener(
  'touchmove',
  (event) => {
    if (event.touches.length > 1) event.preventDefault()
  },
  { passive: false },
)
let lastTouchEnd = 0
document.addEventListener(
  'touchend',
  (event) => {
    const now = Date.now()
    // Double-tap rapide hors champ de saisie : on annule le zoom (le clic du 1er tap a déjà eu lieu).
    if (now - lastTouchEnd < 300 && !event.target.closest?.('input, textarea, select')) event.preventDefault()
    lastTouchEnd = now
  },
  { passive: false },
)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
)
