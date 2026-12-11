import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { App } from './App'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { PwaInstallPrompt } from './components/PwaInstallPrompt'
import './styles.css'

const preloadRecoveryKey = 'quorvia:preload-recovery-at'
try {
  if (sessionStorage.getItem(preloadRecoveryKey)) {
    window.setTimeout(() => sessionStorage.removeItem(preloadRecoveryKey), 30_000)
  }
} catch { /* storage may be disabled; the error boundary remains the fallback */ }

window.addEventListener('vite:preloadError', event => {
  try {
    const previousRecovery = Number(sessionStorage.getItem(preloadRecoveryKey) ?? 0)
    if (previousRecovery && Date.now() - previousRecovery < 30_000) return
    sessionStorage.setItem(preloadRecoveryKey, String(Date.now()))
    event.preventDefault()
    window.location.reload()
  } catch { /* let React's error boundary handle it if recovery storage is unavailable */ }
})

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

function RecoverableApp() {
  const location = useLocation()
  return <AppErrorBoundary resetKey={location.key}><App /><PwaInstallPrompt /></AppErrorBoundary>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <RecoverableApp />
    </BrowserRouter>
  </StrictMode>,
)
