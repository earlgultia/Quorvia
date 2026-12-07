import { useEffect, useState } from 'react'
import { ArrowDownToLine, Check, Share, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function PwaInstallPrompt() {
  const [platform, setPlatform] = useState<'ios' | 'android' | null>(null)
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const userAgent = navigator.userAgent
    const appleMobile = /iPhone|iPad|iPod/i.test(userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const android = /Android/i.test(userAgent)
    setPlatform(appleMobile ? 'ios' : android ? 'android' : null)
    setInstalled(isStandalone())
    setDismissed(window.sessionStorage.getItem('quorvia-install-dismissed') === '1')

    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
      setPlatform('android')
    }
    const onInstalled = () => {
      setInstalled(true)
      setHelpOpen(false)
      setInstallPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const dismiss = () => {
    setDismissed(true)
    window.sessionStorage.setItem('quorvia-install-dismissed', '1')
  }

  const install = async () => {
    if (installPrompt) {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
      setInstallPrompt(null)
      return
    }
    setHelpOpen(true)
  }

  if (!platform || installed || dismissed) return null

  return <>
    <aside className="pwa-install-banner" aria-label="Install Quorvia">
      <span className="pwa-install-icon"><ArrowDownToLine size={19} /></span>
      <span className="pwa-install-copy"><strong>Take Quorvia with you</strong><small>{platform === 'ios' ? 'Add it to your Home Screen for quick access.' : 'Install the app for a focused learning experience.'}</small></span>
      <button type="button" className="pwa-install-action" onClick={install}>{platform === 'ios' ? 'Add to Home Screen' : 'Install now'}</button>
      <button type="button" className="pwa-install-dismiss" aria-label="Dismiss install message" onClick={dismiss}><X size={17} /></button>
    </aside>
    {helpOpen && <div className="pwa-help-backdrop" onClick={() => setHelpOpen(false)}>
      <section className="pwa-help-dialog" role="dialog" aria-modal="true" aria-labelledby="pwa-help-title" onClick={event => event.stopPropagation()}>
        <button type="button" className="pwa-help-close" aria-label="Close instructions" onClick={() => setHelpOpen(false)}><X size={18} /></button>
        <span className="pwa-install-icon"><ArrowDownToLine size={20} /></span>
        <h2 id="pwa-help-title">Add Quorvia to your Home Screen</h2>
        {platform === 'ios' ? <ol><li>Tap the <Share size={16} aria-label="Share" /> Share button in Safari.</li><li>Scroll the share menu and tap <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong> to finish.</li></ol> : <ol><li>Open your browser menu using the <strong>⋮</strong> button.</li><li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm to add Quorvia to your device.</li></ol>}
        <p><Check size={16} /> The installed app opens directly to sign in.</p>
      </section>
    </div>}
  </>
}
