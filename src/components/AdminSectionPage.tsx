import type { ReactNode } from 'react'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

export function AdminSectionPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <div className="page-content admin-route-page">
    <div className="admin-route-back"><Link to="/"><ArrowLeft size={15} /> Admin overview</Link><span><ShieldCheck size={14} /> Super admin</span></div>
    <header className="admin-route-title"><div className="eyebrow eyebrow-dark">ADMINISTRATION</div><h1>{title}</h1><p>{description}</p></header>
    {children}
  </div>
}
