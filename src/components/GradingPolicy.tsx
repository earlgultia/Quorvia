import { useCallback, useEffect, useState } from 'react'
import { Award, Plus, Save, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Button } from './ui/button'
import { Input } from './ui/input'

type GradeBand = { id: string; label: string; minimum_percentage: number; description: string; position: number }
type Policy = { id: boolean; passing_percentage: number; updated_at: string }

export function GradingPolicy() {
  const [passing, setPassing] = useState('75')
  const [bands, setBands] = useState<GradeBand[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = useCallback(async () => {
    if (!supabase) { setLoading(false); return }
    const [policyResult, bandsResult] = await Promise.all([
      supabase.from('school_grading_policies').select('id,passing_percentage,updated_at').eq('id', true).maybeSingle(),
      supabase.from('school_grade_bands').select('id,label,minimum_percentage,description,position').order('position'),
    ])
    const failure = policyResult.error || bandsResult.error
    if (failure) setError(failure.message)
    else {
      const policy = policyResult.data as Policy | null
      if (policy) setPassing(String(policy.passing_percentage))
      setBands((bandsResult.data ?? []) as GradeBand[])
    }
    setLoading(false)
  }, [])
  useEffect(() => { void load() }, [load])
  const updateBand = (id: string, key: 'label' | 'minimum_percentage' | 'description', value: string) => {
    setBands(current => current.map(band => band.id === id ? { ...band, [key]: key === 'minimum_percentage' ? Number(value) : value } : band))
  }
  const addBand = () => {
    if (bands.length >= 12) return
    setBands(current => [...current, { id: 'draft-' + Date.now() + '-' + Math.random().toString(36).slice(2), label: '', minimum_percentage: 50, description: '', position: current.length + 1 }])
  }
  const removeBand = (id: string) => setBands(current => current.filter(band => band.id !== id))
  const save = async () => {
    if (!supabase) return
    const threshold = Number(passing)
    const normalized = bands.map(band => ({ ...band, label: band.label.trim(), description: band.description.trim() }))
    const labels = normalized.map(band => band.label.toLowerCase())
    const minima = normalized.map(band => band.minimum_percentage)
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) { setError('Passing percentage must be from 0 to 100.'); return }
    if (normalized.length < 2 || normalized.length > 12) { setError('Add between 2 and 12 grade bands.'); return }
    if (normalized.some(band => !band.label || band.label.length > 30 || !Number.isFinite(band.minimum_percentage) || band.minimum_percentage < 0 || band.minimum_percentage > 100 || band.description.length > 160)) { setError('Check each band label, description, and percentage.'); return }
    if (new Set(labels).size !== labels.length) { setError('Grade band labels must be unique.'); return }
    if (new Set(minima).size !== minima.length) { setError('Grade band percentages must be unique.'); return }
    if (!minima.includes(0)) { setError('Keep a 0 percent band at the base of the scale.'); return }
    setBusy(true); setError(''); setNotice('')
    const orderedBands = [...normalized].sort((left, right) => right.minimum_percentage - left.minimum_percentage)
    const { error: saveError } = await supabase.rpc('save_school_grading_policy', { p_passing_percentage: threshold, p_bands: orderedBands.map(({ label, minimum_percentage, description }) => ({ label, minimum_percentage, description })) })
    setBusy(false)
    if (saveError) setError(saveError.message)
    else { setNotice('School grading policy saved.'); await load() }
  }
  return <section className="panel grading-policy-panel"><div className="admin-heading"><div className="panel-mark"><Award size={18} /></div><div><span className="section-kicker">SCHOOL SETTINGS</span><h2>Grading policy</h2></div></div><p className="grading-policy-intro">Set the school passing threshold and the percentage bands used to describe achievement. Each band applies from its minimum percentage up to the next band.</p>{error && <div className="inline-error" role="alert">{error}</div>}{notice && <div className="form-success" role="status">{notice}</div>}{loading ? <div className="admin-empty">Loading grading policy…</div> : <><div className="grading-pass-row"><label>Passing percentage<Input type="number" min="0" max="100" step="0.01" value={passing} onChange={event => setPassing(event.target.value)} /><small>Students at or above this percentage meet the passing threshold.</small></label><strong>{passing || '0'}%</strong></div><div className="grade-bands-heading"><div><h3>Grade bands</h3><p>Use a unique label and minimum percentage for each band.</p></div><Button variant="outline" size="sm" onClick={addBand} disabled={busy || bands.length >= 12}><Plus size={14} /> Add band</Button></div><div className="grade-bands-list">{bands.map(band => <div className="grade-band-row" key={band.id}><label>Label<Input maxLength={30} value={band.label} onChange={event => updateBand(band.id, 'label', event.target.value)} /></label><label>Minimum %<Input type="number" min="0" max="100" step="0.01" value={band.minimum_percentage} onChange={event => updateBand(band.id, 'minimum_percentage', event.target.value)} /></label><label>Description<Input maxLength={160} value={band.description} onChange={event => updateBand(band.id, 'description', event.target.value)} placeholder="Optional explanation" /></label><button className="row-delete" type="button" aria-label={'Remove grade band ' + band.label} disabled={busy || band.minimum_percentage === 0} onClick={() => removeBand(band.id)}><Trash2 size={14} /></button></div>)}</div><div className="grading-policy-actions"><Button onClick={() => void save()} disabled={busy || !bands.length}><Save size={14} /> {busy ? 'Saving…' : 'Save grading policy'}</Button><span>At least one 0% band is required.</span></div></>}</section>
}
