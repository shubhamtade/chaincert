import { useEffect, useState } from 'react'
import { BadgeCheck, Globe, Building2 } from 'lucide-react'
import api, { errMsg } from '../lib/api'
import { Badge, Card, EmptyState, ErrorBox, PageHeader, PageLoader } from '../components/ui'
import { fmtDate, short } from '../lib/utils'

export default function Issuers() {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { api.get('/issuers').then((r) => setList(r.data)).catch((e) => setErr(errMsg(e))) }, [])
  return (
    <div className="container-x py-10">
      <PageHeader title="Verified issuers" subtitle="Institutions approved to issue certificates on ChainCert." />
      <ErrorBox>{err}</ErrorBox>
      {!list && !err && <PageLoader />}
      {list && !list.length && <Card><EmptyState icon={Building2} title="No issuers yet" text="Approved institutions will appear here." /></Card>}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {list?.map((i) => (
          <Card key={i.address} className="p-5">
            <div className="flex items-start gap-3">
              {i.logo_url ? <img src={i.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" /> :
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 text-lg font-bold text-white">{(i.name || '?')[0]}</span>}
              <div className="min-w-0">
                <h3 className="flex items-center gap-1.5 font-semibold text-slate-900"><span className="truncate">{i.name}</span><BadgeCheck className="h-4 w-4 shrink-0 text-brand-600" /></h3>
                {i.website && <a href={i.website} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-sm text-brand-600 hover:underline"><Globe className="h-3.5 w-3.5" />{i.website.replace(/^https?:\/\//, '')}</a>}
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
              <Badge tone="brand">{i.certificate_count ?? 0} certificates</Badge>
              <span className="text-xs text-slate-400">Since {fmtDate(i.added_at)}</span>
            </div>
            <p className="mt-2 font-mono text-xs text-slate-400">{short(i.address, 10, 8)}</p>
          </Card>
        ))}
      </div>
    </div>
  )
}
