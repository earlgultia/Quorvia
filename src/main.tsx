import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { App } from './App'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { PwaInstallPrompt } from './components/PwaInstallPrompt'
import './styles.css'

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

function RecoverableApp() {
  const location = useLocation()
  return <AppErrorBoundary key={location.key}><App /><PwaInstallPrompt /></AppErrorBoundary>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <RecoverableApp />
    </BrowserRouter>
  </StrictMode>,
)
