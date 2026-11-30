import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { FilePlus2, FileCheck2, Ban, Clock, Eye, Upload, Server, Blocks, ChevronRight, TrendingUp, PieChart, ShieldCheck, Sparkles } from 'lucide-react'
import api, { errMsg } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { Button, Card, CardHeader, CopyButton, ErrorBox, EmptyState } from '../../components/ui'
import { StatusBadge } from '../../components/CertParts'
import { AreaChart, CountUp, Donut, FadeItem, KpiCard, LiveDot, Skeleton, Stagger } from '../../components/fx'
import { fmtDate, short, cn } from '../../lib/utils'

const DAY = 86400000
const pad = (n) => String(n).padStart(2, '0')
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

function buildSeries(items, range) {
  const now = new Date()
  const out = []
  if (range === '14d') {
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
      out.push({ k: key(d), label: `${d.getDate()}/${d.getMonth() + 1}`, full: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), value: 0 })
    }
    const idx = Object.fromEntries(out.map((o, i) => [o.k, i]))
    items.forEach((c) => { const i = idx[(c.issued_on || '').slice(0, 10)]; if (i != null) out[i].value++ })
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      out.push({ k: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, label: d.toLocaleDateString(undefined, { month: 'short' }), full: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), value: 0 })
    }
    const idx = Object.fromEntries(out.map((o, i) => [o.k, i]))
    items.forEach((c) => { const i = idx[(c.issued_on || '').slice(0, 7)]; if (i != null) out[i].value++ })
  }
  return out
}

function Greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function Dashboard() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [s, setS] = useState(null)
  const [certs, setCerts] = useState(null)
  const [health, setHealth] = useState(null)
  const [inst, setInst] = useState(null)
  const [err, setErr] = useState('')
  const [range, setRange] = useState('14d')

  useEffect(() => {
    api.get('/issuer/stats').then((r) => setS(r.data)).catch((e) => setErr(errMsg(e)))
    api.get('/certificates', { params: { page_size: 100 } }).then((r) => setCerts(r.data)).catch(() => setCerts({ items: [], total: 0 }))
    api.get('/health').then((r) => setHealth(r.data)).catch(() => setHealth({ error: true }))
    if (user?.issuer_address) api.get(`/issuers/${user.issuer_address}`).then((r) => setInst(r.data)).catch(() => {})
  }, [user?.issuer_address])

  const series = useMemo(() => buildSeries(certs?.items || [], range), [certs, range])
  const periodTotal = series.reduce((a, b) => a + b.value, 0)
  const counts = useMemo(() => {
    const c = { valid: 0, revoked: 0, expired: 0 }
    ;(certs?.items || []).forEach((x) => { if (x.status === 'revoked') c.revoked++; else if (x.status === 'expired') c.expired++; else if (x.status === 'valid') c.valid++ })
    return c
  }, [certs])
  const segments = [
    { label: 'Valid', value: counts.valid, color: '#10b981' },
    { label: 'Revoked', value: counts.revoked, color: '#ef4444' },
    { label: 'Expired', value: counts.expired, color: '#f59e0b' },
  ]
  const totalCerts = counts.valid + counts.revoked + counts.expired
  const chain = health?.chain || {}
  const first = (user?.name || 'there').split(' ')[0]

  return (
    <div className="container-x py-6 sm:py-8">
      {/* Hero */}
      <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-violet-600 to-fuchsia-600 p-6 text-white shadow-xl sm:p-9">
        <div className="blob pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-white/20 blur-3xl" />
        <div className="blob blob-b pointer-events-none absolute -bottom-24 left-1/4 h-72 w-72 rounded-full bg-fuchsia-300/30 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-medium text-white/80"><Sparkles className="h-4 w-4" /><Greeting />,</p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{first}</h1>
            <p className="mt-2 flex items-center gap-2 text-white/85">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {inst?.name ? <span className="truncate font-medium">{inst.name}</span> : <span className="skeleton inline-block h-4 w-40 rounded bg-white/30" />}
              {inst?.active && <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">Verified issuer</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button as={Link} to="/app/issue" className="!bg-white !bg-none !text-brand-700 hover:!bg-brand-50"><FilePlus2 className="h-4 w-4" />Issue certificate</Button>
            <Button as={Link} to="/app/bulk" className="!border !border-white/40 !bg-white/10 !bg-none !text-white backdrop-blur hover:!bg-white/20"><Upload className="h-4 w-4" />Bulk issue</Button>
            <Button as={Link} to="/app/certificates" className="!bg-transparent !bg-none !text-white hover:!bg-white/10">All certificates<ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </motion.section>

      <div className="mt-4"><ErrorBox>{err}</ErrorBox></div>

      {/* KPIs */}
      {!s && !err ? (
        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : s && (
        <Stagger className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <KpiCard icon={FileCheck2} label="Issued" value={s.issued} grad="from-brand-500 to-violet-600" glow="bg-brand-500" />
          <KpiCard icon={Ban} label="Revoked" value={s.revoked} grad="from-rose-500 to-red-600" glow="bg-red-500" />
          <KpiCard icon={Clock} label="Expired" value={s.expired} grad="from-amber-400 to-orange-500" glow="bg-amber-500" />
          <KpiCard icon={Eye} label="Verifications (month)" value={s.verifications_month} grad="from-emerald-400 to-teal-600" glow="bg-emerald-500" />
        </Stagger>
      )}

      {/* Charts */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader icon={TrendingUp} title="Certificates issued" subtitle={certs ? `${periodTotal} in the last ${range === '14d' ? '14 days' : '6 months'}` : 'Loading...'}
            action={
              <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium" role="tablist">
                {[['14d', '14 days'], ['6m', '6 months']].map(([v, l]) => (
                  <button key={v} role="tab" aria-selected={range === v} onClick={() => setRange(v)} className={cn('rounded-md px-2.5 py-1 transition', range === v ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{l}</button>
                ))}
              </div>} />
          <div className="p-4 sm:p-5">
            {!certs ? <Skeleton className="h-44" /> : <AreaChart key={range} data={series} />}
          </div>
        </Card>
        <Card>
          <CardHeader icon={PieChart} title="Status breakdown" subtitle="Across your certificates" />
          <div className="p-5">
            {!certs ? <Skeleton className="mx-auto h-40 w-40 !rounded-full" /> : (
              <>
                <Donut segments={segments} center={<><span className="text-3xl font-bold text-slate-900"><CountUp value={totalCerts} /></span><span className="text-xs text-slate-500">total</span></>} />
                <ul className="mt-5 space-y-2 text-sm">
                  {segments.map((g) => (
                    <li key={g.label} className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />{g.label}</span>
                      <span className="font-semibold text-slate-900">{g.value}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Recent + chain */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Recent certificates" subtitle="Your latest issued credentials" action={<Button as={Link} to="/app/certificates" variant="ghost" size="sm">View all</Button>} />
          {!s ? (
            <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : !s.recent?.length ? (
            <EmptyState title="No certificates issued yet" text="Issue your first certificate to see it here." action={<Button as={Link} to="/app/issue" size="sm"><FilePlus2 className="h-4 w-4" />Issue certificate</Button>} />
          ) : (
            <Stagger className="divide-y divide-slate-100">
              {s.recent.map((r) => (
                <FadeItem key={r.human_id} onClick={() => nav(`/app/certificates/${r.human_id}`)}
                  className="group flex cursor-pointer items-center gap-3 px-5 py-3.5 transition hover:bg-slate-50">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-100 to-violet-100 text-sm font-bold text-brand-700">{(r.holder_name || '?')[0].toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-900">{r.holder_name}</p>
                    <p className="truncate text-xs text-slate-500">{r.title} <span className="hidden sm:inline">- <span className="font-mono">{r.human_id}</span></span></p>
                  </div>
                  <span className="hidden text-xs text-slate-400 sm:block">{fmtDate(r.issued_on)}</span>
                  <StatusBadge status={r.status} />
                  <ChevronRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
                </FadeItem>
              ))}
            </Stagger>
          )}
        </Card>

        <Card className="overflow-hidden">
          <CardHeader icon={Blocks} title="On-chain status" subtitle="Registry connection" />
          <div className="p-5">
            {!health ? <div className="space-y-3"><Skeleton className="h-6" /><Skeleton className="h-6" /><Skeleton className="h-6" /></div>
              : health.error ? <p className="text-sm text-red-600">API offline</p> : (
                <dl className="space-y-4 text-sm">
                  <div className="flex items-center justify-between">
                    <dt className="text-slate-500">Network</dt>
                    <dd className="flex items-center gap-2 font-medium text-slate-900"><LiveDot tone={chain.connected === false ? 'red' : chain.mode === 'evm' ? 'emerald' : 'amber'} /><Server className="h-4 w-4 text-slate-400" />{chain.mode === 'evm' ? 'Hardhat local chain' : 'Simulated chain'}</dd>
                  </div>
                  <div className="flex items-center justify-between"><dt className="text-slate-500">Chain ID</dt><dd className="font-mono font-medium text-slate-900">{chain.chain_id ?? '-'}</dd></div>
                  {chain.block_number != null && <div className="flex items-center justify-between"><dt className="text-slate-500">Latest block</dt><dd className="font-mono font-medium text-slate-900">#{chain.block_number}</dd></div>}
                  <div>
                    <dt className="text-slate-500">Contract</dt>
                    <dd className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">
                      <span className="truncate">{chain.contract_address ? short(chain.contract_address, 10, 8) : 'n/a'}</span>
                      {chain.contract_address && <CopyButton text={chain.contract_address} />}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between"><dt className="text-slate-500">Storage</dt><dd className="font-medium capitalize text-slate-900">{health.ipfs || '-'}</dd></div>
                </dl>
              )}
          </div>
        </Card>
      </div>
    </div>
  )
}
