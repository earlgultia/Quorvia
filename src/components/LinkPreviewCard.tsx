import { ExternalLink, Link2 } from 'lucide-react'

type PreviewUrl = { href: string; host: string; path: string }
type Props = { url: string; title?: string; description?: string; compact?: boolean }

export function parsePreviewUrl(value: string): PreviewUrl | null {
  const trimmed = value.trim().slice(0, 2048)
  try {
    const parsed = new URL(trimmed)
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null
    const path = `${parsed.pathname}${parsed.search}`
    return { href: parsed.href, host: parsed.hostname.replace(/^www\./i, ''), path: path === '/' ? '' : path }
  } catch { return null }
}

export function findFirstWebUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i)?.[0]
  if (!match) return null
  const candidate = match.replace(/[.,!?;:)]+$/, '')
  return parsePreviewUrl(candidate) ? candidate : null
}

export function LinkPreviewCard({ url, title, description, compact = false }: Props) {
  const preview = parsePreviewUrl(url)
  if (!preview) return null
  return <a className={`link-preview-card${compact ? ' link-preview-compact' : ''}`} href={preview.href} target="_blank" rel="noopener noreferrer" aria-label={`Open ${preview.host}${preview.path ? `, ${preview.path}` : ''} in a new tab`}><span className="link-preview-icon"><Link2 size={17} /></span><span className="link-preview-copy"><small>LINK PREVIEW</small><strong>{title?.trim() || preview.host}</strong>{preview.path && <span className="link-preview-path">{preview.host}{preview.path}</span>}{description?.trim() && <span className="link-preview-description">{description}</span>}</span><ExternalLink size={15} className="link-preview-open" /></a>
}
