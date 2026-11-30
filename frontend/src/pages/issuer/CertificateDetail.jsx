import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Ban, Mail, ExternalLink, Eye } from 'lucide-react'
import api, { errMsg } from '../../lib/api'
import { Button, Card, CardHeader, CopyButton, ErrorBox, PageLoader } from '../../components/ui'
import { RevokeModal, StatusBadge } from '../../components/CertParts'
import { fmtDate, fmtDateTime } from '../../lib/utils'
import { useToast } from '../../context/ToastContext'

const Row = ({ k, v, mono, copy }) => v == null || v === '' ? null : (
  <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:justify-between sm:gap-4">
    <dt className="shrink-0 text-sm text-slate-500">{k}</dt>
    <dd className={`min-w-0 break-all text-sm font-medium text-slate-900 sm:text-right ${mono ? 'font-mono text-xs' : ''}`}>{v}{copy && <CopyButton text={String(v)} className="ml-1 inline-flex" />}</dd>
  </div>
)

export default function CertificateDetail() {
  const { id } = useParams()
  const toast = useToast()
  const [c, setC] = useState(null)
  const [err, setErr] = useState('')
  const [revoke, setRevoke] = useState(false)
  const load = useCallback(() => { api.get(`/certificates/${id}`).then((r) => setC(r.data)).catch((e) => setErr(errMsg(e))) }, [id])
  useEffect(load, [load])

  const email = async () => { try { await api.post(`/certificates/${id}/email`); toast.success('Email queued') } catch (e) { toast.error(errMsg(e)) } }

  if (err) return <div className="container-x py-10"><ErrorBox>{err}</ErrorBox></div>
  if (!c) return <PageLoader />
  return (
    <div className="container-x max-w-4xl py-8">
      <Link to="/app/certificates" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />All certificates</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl font-bold text-slate-900">{c.title}</h1><StatusBadge status={c.status} /></div>
          <p className="mt-1 text-slate-500">{c.holder_name} - <span className="font-mono text-sm">{c.human_id}</span></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button as="a" href={c.pdf_url} target="_blank" rel="noreferrer"><Download className="h-4 w-4" />PDF</Button>
          <Button as={Link} to={`/verify/${c.human_id}`} variant="secondary"><ExternalLink className="h-4 w-4" />Verify page</Button>
          <Button variant="secondary" onClick={email}><Mail className="h-4 w-4" />Email</Button>
          {c.status !== 'revoked' && <Button variant="danger" onClick={() => setRevoke(true)}><Ban className="h-4 w-4" />Revoke</Button>}
        </div>
      </div>
      {c.status === 'revoked' && (
        <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Revoked {fmtDateTime(c.revoked_at)} - {c.revoke_reason_text}{c.revoke_note ? `: ${c.revoke_note}` : ''}</div>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader title="Certificate" />
          <dl className="divide-y divide-slate-100 px-5">
            <Row k="Holder" v={c.holder_name} /><Row k="Email" v={c.holder_email} /><Row k="Type" v={c.cred_type} /><Row k="Grade" v={c.grade} />
            <Row k="Hours" v={c.hours} /><Row k="Description" v={c.description} /><Row k="Issued on" v={fmtDate(c.issued_on)} /><Row k="Expires on" v={c.expires_on ? fmtDate(c.expires_on) : 'No expiry'} />
            <div className="flex items-center justify-between py-2.5 text-sm"><dt className="text-slate-500">Verifications</dt><dd className="flex items-center gap-1 font-medium"><Eye className="h-4 w-4 text-slate-400" />{c.verification_count ?? 0}</dd></div>
          </dl>
        </Card>
        <Card>
          <CardHeader title="On-chain data" />
          <dl className="divide-y divide-slate-100 px-5">
            <Row k="Chain" v={`${c.chain_mode} (${c.chain_id})`} /><Row k="Contract" v={c.contract_address} mono copy /><Row k="Tx hash" v={c.tx_hash} mono copy />
            <Row k="Block" v={c.block_number} /><Row k="Certificate ID" v={c.cert_id} mono copy /><Row k="Data hash" v={c.data_hash} mono copy /><Row k="File hash" v={c.file_hash} mono copy />
            <Row k="Metadata CID" v={c.cid} mono copy /><Row k="PDF CID" v={c.pdf_cid} mono copy />
          </dl>
        </Card>
      </div>
      {c.metadata && (
        <Card className="mt-5"><CardHeader title="Pinned metadata (JSON)" /><pre className="max-h-80 overflow-auto p-5 text-xs text-slate-700">{JSON.stringify(c.metadata, null, 2)}</pre></Card>
      )}
      <RevokeModal cert={c} open={revoke} onClose={() => setRevoke(false)} onDone={load} />
    </div>
  )
}
