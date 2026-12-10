import { Component, type ErrorInfo, type ReactNode } from 'react'

type State = { failed: boolean }

export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Quorvia page failed to load.', error, info.componentStack)
  }

  render() {
    if (this.state.failed) {
      if (typeof window !== 'undefined' && (window as Window & { __quorviaSigningOut?: boolean }).__quorviaSigningOut) {
        return <main className="screen-center" role="status"><div className="loading-mark" /><span>Signing out…</span></main>
      }
      return <main className="app-recovery" role="alert"><div className="app-recovery-card"><span className="app-recovery-mark">Q</span><span className="section-kicker">QUORVIA WORKSPACE</span><h1>This page could not load</h1><p>Reconnect to the internet if needed, then reload Quorvia to continue.</p><button type="button" className="button button-primary" onClick={() => window.location.reload()}>Reload Quorvia</button></div></main>
    }
    return this.props.children
  }
}
