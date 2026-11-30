import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, Eye, Download, Link2, Mail, Ban, ChevronLeft, ChevronRight, FilePlus2 } from 'lucide-react'
import api, { errMsg } from '../../lib/api'
import { Button, Card, ErrorBox, Input, PageHeader, PageLoader, Select, Table } from '../../components/ui'
import { RevokeModal, StatusBadge } from '../../components/CertParts'
import { fmtDate } from '../../lib/utils'
import { useToast } from '../../context/ToastContext'

export default function Certificates() {
  const nav = useNavigate()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [revoke, setRevoke] = useState(null)
  const size = 15

  const load = useCallback(() => {
    api.get('/certificates', { params: { q, status, page, page_size: size } }).then((r) => { setData(r.data); setErr('') }).catch((e) => setErr(errMsg(e)))
  }, [q, status, page])

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  const act = (fn) => (e) => { e.stopPropagation(); fn() }
  const copy = (r) => { navigator.clipboard.writeText(`${window.location.origin}/verify/${r.human_id}`); toast.success('Verify link copied') }
  const email = async (r) => { try { await api.post(`/certificates/${r.human_id}/email`); toast.success('Email queued for ' + r.holder_email) } catch (e) { toast.error(errMsg(e)) } }
  const pages = data ? Math.max(1, Math.ceil(data.total / size)) : 1

  const ib = 'rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-700'
  return (
    <div className="container-x py-8">
      <PageHeader title="Certificates" subtitle="Everything you have issued." action={<Button as={Link} to="/app/issue"><FilePlus2 className="h-4 w-4" />Issue</Button>} />
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <div className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Search by name, title or ID" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} /></div>
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} className="sm:w-48">
            <option value="">All statuses</option><option value="valid">Valid</option><option value="revoked">Revoked</option><option value="expired">Expired</option>
          </Select>
        </div>
        <ErrorBox>{err}</ErrorBox>
        {!data && !err ? <PageLoader /> : data && (
          <Table empty="No certificates found" rows={data.items} onRowClick={(r) => nav(`/app/certificates/${r.human_id}`)} columns={[
            { key: 'human_id', header: 'ID', render: (r) => <span className="font-mono text-xs">{r.human_id}</span> },
            { key: 'holder_name', header: 'Holder', render: (r) => <div><p className="font-medium text-slate-900">{r.holder_name}</p><p className="text-xs text-slate-500">{r.holder_email}</p></div> },
            { key: 'title', header: 'Title', className: 'hidden md:table-cell' },
            { key: 'issued_on', header: 'Issued', className: 'hidden lg:table-cell', render: (r) => fmtDate(r.issued_on) },
            { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'actions', header: '', className: 'text-right', render: (r) => (
              <div className="flex justify-end gap-0.5">
                <button className={ib} title="View" onClick={act(() => nav(`/app/certificates/${r.human_id}`))}><Eye className="h-4 w-4" /></button>
                <a className={ib} title="Download PDF" href={r.pdf_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}><Download className="h-4 w-4" /></a>
                <button className={ib} title="Copy verify link" onClick={act(() => copy(r))}><Link2 className="h-4 w-4" /></button>
                <button className={ib} title="Email holder" onClick={act(() => email(r))}><Mail className="h-4 w-4" /></button>
                {r.status !== 'revoked' && <button className={`${ib} hover:!text-red-600`} title="Revoke" onClick={act(() => setRevoke(r))}><Ban className="h-4 w-4" /></button>}
              </div>) },
          ]} />
        )}
        {data && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <span>{data.total} total</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
              <span>Page {page} / {pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        )}
      </Card>
      <RevokeModal cert={revoke} open={!!revoke} onClose={() => setRevoke(null)} onDone={load} />
    </div>
  )
}
