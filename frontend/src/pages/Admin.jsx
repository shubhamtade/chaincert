import { useCallback, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Check, X, Trash2, PauseCircle, PlayCircle, Inbox, Building2, Server, ShieldCheck, FileCheck2, Eye, Sparkles } from 'lucide-react'
import api, { errMsg } from '../lib/api'
import { Badge, Button, Card, CardHeader, CopyButton, ErrorBox, Modal, PageLoader, Table, Tabs } from '../components/ui'
import { KpiCard, LiveDot, Skeleton, Stagger } from '../components/fx'
import { fmtDate, short } from '../lib/utils'
import { useToast } from '../context/ToastContext'

export default function Admin() {
  const toast = useToast()
  const [tab, setTab] = useState('requests')
  const [reqs, setReqs] = useState(null)
  const [issuers, setIssuers] = useState(null)
  const [contract, setContract] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [stats, setStats] = useState(null)

  const load = useCallback(() => {
    api.get('/admin/requests', { params: { status: 'pending' } }).then((r) => setReqs(r.data)).catch((e) => setErr(errMsg(e)))
    api.get('/admin/issuers').then((r) => setIssuers(r.data)).catch((e) => setErr(errMsg(e)))
    api.get('/stats').then((r) => setStats(r.data)).catch(() => {})
    api.get('/admin/contract').then((r) => setContract(r.data)).catch((e) => setErr(errMsg(e)))
  }, [])
  useEffect(load, [load])

  const run = async (key, fn, ok) => {
    setBusy(key)
    try { await fn(); toast.success(ok); load() } catch (e) { toast.error(errMsg(e)) } finally { setBusy('') }
  }

  const tabs = [
    { id: 'requests', label: 'Requests', icon: Inbox, count: reqs?.length },
    { id: 'issuers', label: 'Issuers', icon: Building2, count: issuers?.length },
    { id: 'contract', label: 'Contract', icon: Server },
  ]

  return (
    <div className="container-x py-8">
      <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-brand-800 to-violet-700 p-6 text-white shadow-xl sm:p-8">
        <div className="blob pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-violet-400/30 blur-3xl" />
        <div className="blob blob-b pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-brand-400/30 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-medium text-white/70"><Sparkles className="h-4 w-4" />Registry control center</p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">Administration</h1>
            <p className="mt-2 text-white/75">Approve institutions and manage the registry contract.</p>
          </div>
          {contract && (
            <span className="flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-sm backdrop-blur">
              <LiveDot tone={contract.paused ? 'amber' : contract.connected ? 'emerald' : 'red'} />{contract.paused ? 'Contract paused' : contract.connected ? 'Chain live' : 'Chain offline'}
            </span>
          )}
        </div>
      </motion.section>
      {!stats ? (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : (
        <Stagger className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard icon={Building2} label="Verified issuers" value={stats.issuers} grad="from-brand-500 to-violet-600" glow="bg-brand-500" />
          <KpiCard icon={Inbox} label="Pending requests" value={reqs ? reqs.length : 0} grad="from-amber-400 to-orange-500" glow="bg-amber-500" />
          <KpiCard icon={FileCheck2} label="Certificates issued" value={stats.issued} grad="from-sky-500 to-indigo-600" glow="bg-sky-500" />
          <KpiCard icon={Eye} label="Verifications" value={stats.verified} grad="from-emerald-400 to-teal-600" glow="bg-emerald-500" />
        </Stagger>
      )}
      <ErrorBox>{err}</ErrorBox>
      <Tabs tabs={tabs} value={tab} onChange={setTab} className="mb-5 max-w-xl" />
      <AnimatePresence mode="wait" initial={false}>
      <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
      {tab === 'requests' && (
        <Card>
          {!reqs ? <PageLoader /> : <Table empty="No pending requests" rows={reqs} columns={[
            { key: 'org_name', header: 'Organisation', render: (r) => <div><p className="font-medium text-slate-900">{r.org_name}</p><p className="text-xs text-slate-500">{r.website}</p></div> },
            { key: 'contact_name', header: 'Contact', className: 'hidden md:table-cell', render: (r) => <div><p>{r.contact_name}</p><p className="text-xs text-slate-500">{r.email}</p></div> },
            { key: 'note', header: 'Note', className: 'hidden lg:table-cell max-w-xs truncate' },
            { key: 'created_at', header: 'Applied', className: 'hidden sm:table-cell', render: (r) => fmtDate(r.created_at) },
            { key: 'a', header: '', className: 'text-right', render: (r) => (
              <div className="flex justify-end gap-2">
                <Button size="sm" loading={busy === 'a' + r.id} onClick={() => run('a' + r.id, () => api.post(`/admin/requests/${r.id}/approve`), 'Issuer approved and registered on-chain')}><Check className="h-4 w-4" />Approve</Button>
                <Button size="sm" variant="secondary" loading={busy === 'r' + r.id} onClick={() => run('r' + r.id, () => api.post(`/admin/requests/${r.id}/reject`), 'Request rejected')}><X className="h-4 w-4" />Reject</Button>
              </div>) },
          ]} />}
        </Card>
      )}
      {tab === 'issuers' && (
        <Card>
          {!issuers ? <PageLoader /> : <Table empty="No issuers" rows={issuers} columns={[
            { key: 'name', header: 'Name', render: (r) => <div><p className="font-medium text-slate-900">{r.name}</p><p className="text-xs text-slate-500">{r.user_email}</p></div> },
            { key: 'address', header: 'Address', className: 'hidden md:table-cell', render: (r) => <span className="font-mono text-xs">{short(r.address, 10, 8)}</span> },
            { key: 'certificate_count', header: 'Certs', className: 'hidden sm:table-cell' },
            { key: 'active', header: 'Status', render: (r) => <Badge tone={r.active ? 'green' : 'red'}>{r.active ? 'Active' : 'Removed'}</Badge> },
            { key: 'a', header: '', className: 'text-right', render: (r) => r.active && <Button size="sm" variant="danger" onClick={() => setConfirm(r)}><Trash2 className="h-4 w-4" />Remove</Button> },
          ]} />}
        </Card>
      )}
      {tab === 'contract' && (
        <Card>
          <CardHeader title="Registry contract" subtitle="ChainCertRegistry" icon={Server}
            action={contract && <Badge tone={contract.paused ? 'amber' : 'green'}><LiveDot tone={contract.paused ? 'amber' : 'emerald'} />{contract.paused ? 'Paused' : 'Live'}</Badge>} />
          {!contract ? <PageLoader /> : (
            <div className="p-5">
              <dl className="grid gap-3 sm:grid-cols-2">
                {[['Mode', contract.mode], ['Chain ID', contract.chain_id], ['Connected', contract.connected ? 'Yes' : 'No'], ['Block number', contract.block_number], ['Total issued', contract.total_issued], ['RPC URL', contract.rpc_url]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-slate-50 p-3 transition hover:bg-brand-50/60"><dt className="text-xs uppercase tracking-wide text-slate-500">{k}</dt><dd className="truncate text-sm font-semibold text-slate-900">{String(v ?? '-')}</dd></div>))}
                {[['Contract address', contract.contract_address], ['Admin address', contract.admin_address]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-slate-50 p-3 transition hover:bg-brand-50/60 sm:col-span-2"><dt className="text-xs uppercase tracking-wide text-slate-500">{k}</dt><dd className="break-all font-mono text-xs text-slate-800">{v}{v && <CopyButton text={v} />}</dd></div>))}
              </dl>
              <div className="mt-6 border-t border-slate-100 pt-5">
                {contract.paused
                  ? <Button loading={busy === 'u'} onClick={() => run('u', () => api.post('/admin/unpause'), 'Contract unpaused')}><PlayCircle className="h-4 w-4" />Unpause contract</Button>
                  : <Button variant="danger" loading={busy === 'p'} onClick={() => run('p', () => api.post('/admin/pause'), 'Contract paused')}><PauseCircle className="h-4 w-4" />Pause contract</Button>}
                <p className="mt-2 text-xs text-slate-500">While paused, issuing and revoking are disabled. Verification keeps working.</p>
              </div>
            </div>
          )}
        </Card>
      )}
      </motion.div>
      </AnimatePresence>
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Remove issuer"
        footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="danger" onClick={() => { const a = confirm.address; setConfirm(null); run('x' + a, () => api.post(`/admin/issuers/${a}/remove`), 'Issuer removed') }}>Remove</Button></>}>
        <p className="text-sm text-slate-600">Remove <b>{confirm?.name}</b>? Their existing certificates will show as "issuer removed" and they can no longer issue.</p>
      </Modal>
    </div>
  )
}
