import { useState } from 'react'
import { CheckCircle2, XCircle, AlertTriangle, HelpCircle, Check, Loader2, Circle } from 'lucide-react'
import api, { errMsg } from '../lib/api'
import { Badge, Button, ErrorBox, Modal, Select, Textarea } from './ui'
import { STATUS } from '../lib/utils'
import { useToast } from '../context/ToastContext'

const ICON = { green: CheckCircle2, red: XCircle, amber: AlertTriangle, slate: HelpCircle }
export function StatusBadge({ status }) {
  const s = STATUS[status] || { label: status || 'unknown', tone: 'slate' }
  const I = ICON[s.tone]
  return <Badge tone={s.tone}><I className="h-3 w-3" />{s.label}</Badge>
}

export const REASONS = { 1: 'Issued in error', 2: 'Withdrawn', 3: 'Superseded', 4: 'Fraud', 5: 'Other' }

export function RevokeModal({ cert, open, onClose, onDone }) {
  const toast = useToast()
  const [reason, setReason] = useState(1)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async () => {
    setBusy(true); setErr('')
    try {
      const { data } = await api.post(`/certificates/${cert.human_id}/revoke`, { reason: Number(reason), note })
      toast.success('Certificate revoked on-chain')
      onDone?.(data); onClose()
    } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title={`Revoke ${cert?.human_id || ''}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} onClick={submit}>Revoke certificate</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Revoking is recorded on-chain and cannot be undone. Verifiers will see the certificate as revoked.</p>
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)}>
          {Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Textarea label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <ErrorBox>{err}</ErrorBox>
      </div>
    </Modal>
  )
}

export function TxStepper({ steps, running }) {
  return (
    <ol className="space-y-2">
      {steps.map((s, i) => {
        const ok = s.status === 'ok' || s.status === 'done' || s.status === 'success'
        const fail = s.status === 'error' || s.status === 'failed'
        const active = s.status === 'running' || s.status === 'pending'
        return (
          <li key={i} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <span className="mt-0.5">
              {ok ? <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white"><Check className="h-3 w-3" /></span>
                : fail ? <XCircle className="h-5 w-5 text-red-500" />
                : active ? <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
                : <Circle className="h-5 w-5 text-slate-300" />}
            </span>
            <div className="min-w-0"><p className="text-sm font-medium text-slate-800">{s.name}</p>{s.detail && <p className="break-all text-xs text-slate-500">{s.detail}</p>}</div>
          </li>
        )
      })}
      {running && <li className="flex items-center gap-2 px-1 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Working...</li>}
    </ol>
  )
}
