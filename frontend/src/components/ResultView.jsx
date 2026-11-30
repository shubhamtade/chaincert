import { Link } from 'react-router-dom'
import { BadgeCheck, CheckCircle2, XCircle, AlertTriangle, HelpCircle, ShieldAlert, Download, Printer, Share2, Linkedin, MessageCircle, ExternalLink, Building2, Globe, Calendar, Award, Clock, Link2, FileText } from 'lucide-react'
import { Badge, Card, CardHeader, CopyButton, Button } from './ui'
import { fmtDate, fmtDateTime, short } from '../lib/utils'

const BANNER = {
  valid: { cls: 'from-emerald-500 to-teal-500', icon: CheckCircle2, title: 'Valid certificate', sub: 'Authentic, unaltered and issued by a verified institution.' },
  revoked: { cls: 'from-red-500 to-rose-600', icon: XCircle, title: 'Certificate revoked', sub: 'The issuer has revoked this certificate. It should not be relied on.' },
  tampered: { cls: 'from-red-600 to-rose-700', icon: ShieldAlert, title: 'Tampered or altered', sub: 'The data or file does not match the record stored on the blockchain.' },
  expired: { cls: 'from-amber-500 to-orange-500', icon: AlertTriangle, title: 'Certificate expired', sub: 'This certificate was genuine but is past its expiry date.' },
  issuer_inactive: { cls: 'from-amber-500 to-orange-500', icon: AlertTriangle, title: 'Issuer no longer active', sub: 'The issuing institution has since been removed from the registry.' },
  not_found: { cls: 'from-slate-500 to-slate-600', icon: HelpCircle, title: 'Certificate not found', sub: 'No record exists for this ID. Check the ID and try again.' },
}

export function StatusBanner({ result }) {
  const b = BANNER[result.status] || BANNER.not_found
  const Icon = b.icon
  return (
    <div className={`banner-pop relative overflow-hidden rounded-3xl bg-gradient-to-br ${b.cls} p-6 text-white shadow-lg sm:p-8 print:text-black`}>
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <span className="icon-pop ring-pulse flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/20 ring-4 ring-white/20"><Icon className="h-9 w-9" /></span>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-white/80">{(result.status_label || result.status || '').toString()}</p>
          <h1 className="text-2xl font-bold sm:text-3xl">{b.title}</h1>
          <p className="mt-1 text-white/90">{result.message || b.sub}</p>
          {result.human_id && <p className="mt-2 font-mono text-sm text-white/80">{result.human_id}</p>}
        </div>
      </div>
    </div>
  )
}

function Row({ icon: Icon, label, children }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />}
      <div className="min-w-0 flex-1 sm:flex sm:justify-between sm:gap-4">
        <dt className="text-sm text-slate-500">{label}</dt>
        <dd className="break-words text-sm font-medium text-slate-900 sm:text-right">{children}</dd>
      </div>
    </div>
  )
}

function Hash({ label, value, match }) {
  if (!value) return null
  return (
    <div className="py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
        <div className="flex items-center gap-1">
          {match === true && <Badge tone="green">match</Badge>}
          {match === false && <Badge tone="red">mismatch</Badge>}
          <CopyButton text={value} />
        </div>
      </div>
      <p className="mt-0.5 break-all font-mono text-xs text-slate-700">{value}</p>
    </div>
  )
}

export function ProofPanel({ proof }) {
  if (!proof) return null
  const dataMatch = proof.data_hash_onchain && proof.data_hash_computed ? proof.data_hash_onchain === proof.data_hash_computed : undefined
  const fileMatch = proof.file_hash_onchain && proof.file_hash_uploaded ? proof.file_hash_onchain === proof.file_hash_uploaded : undefined
  const ipfs = proof.cid ? (proof.ipfs_url || `/api/v1/ipfs/${proof.cid}`) : null
  return (
    <Card>
      <CardHeader icon={Link2} title="On-chain proof" subtitle="Cryptographic evidence you can check independently"
        action={<Badge tone={proof.chain_mode === 'evm' ? 'green' : 'amber'}>{proof.chain_mode === 'evm' ? 'Hardhat local chain' : 'Simulated chain'}</Badge>} />
      <div className="divide-y divide-slate-100 px-5 py-2">
        <div className="grid gap-x-6 sm:grid-cols-2">
          <Row label="Chain ID">{proof.chain_id}</Row>
          <Row label="Block">{proof.block_number ?? '-'}</Row>
        </div>
        <Hash label="Contract address" value={proof.contract_address} />
        <Hash label="Transaction hash" value={proof.tx_hash} />
        <Hash label="Data hash (on-chain)" value={proof.data_hash_onchain} match={dataMatch} />
        <Hash label="Data hash (recomputed from metadata)" value={proof.data_hash_computed} match={dataMatch} />
        <Hash label="File hash (on-chain)" value={proof.file_hash_onchain} match={fileMatch} />
        <Hash label="File hash (uploaded PDF)" value={proof.file_hash_uploaded} match={fileMatch} />
        {proof.cid && (
          <div className="py-2.5">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Metadata CID</span>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-xs text-slate-700">{proof.cid}</span>
              <a href={ipfs} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline">View metadata <ExternalLink className="h-3 w-3" /></a>
            </div>
          </div>
        )}
        <div className="grid gap-x-6 sm:grid-cols-2">
          <Row label="Issued at">{fmtDateTime(proof.issued_at)}</Row>
          <Row label="Expires at">{proof.expires_at ? fmtDateTime(proof.expires_at) : 'Never'}</Row>
        </div>
      </div>
    </Card>
  )
}

function ShareBar({ result }) {
  const url = `${window.location.origin}/verify/${result.human_id}`
  const text = encodeURIComponent(`Verified credential on ChainCert: ${url}`)
  return (
    <div className="no-print flex flex-wrap gap-2">
      {result.pdf_url && <Button as="a" href={result.pdf_url} target="_blank" rel="noreferrer" variant="primary"><Download className="h-4 w-4" />Download PDF</Button>}
      <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button>
      <CopyButton text={url} label="Copy link" className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-700" />
      <Button as="a" variant="secondary" target="_blank" rel="noreferrer" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}><Linkedin className="h-4 w-4" />LinkedIn</Button>
      <Button as="a" variant="secondary" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${text}`}><MessageCircle className="h-4 w-4" />WhatsApp</Button>
    </div>
  )
}

export default function ResultView({ result }) {
  const c = result.certificate
  const i = result.issuer
  const r = result.revocation
  return (
    <div className="space-y-5">
      <StatusBanner result={result} />
      {result.status === 'tampered' && result.method === 'pdf' && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">The uploaded file's fingerprint differs from the one recorded when the certificate was issued. It may have been edited or is a different document.</div>
      )}
      {r && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5">
          <h3 className="flex items-center gap-2 font-semibold text-red-800"><XCircle className="h-5 w-5" />Revocation details</h3>
          <dl className="mt-2 grid gap-1 text-sm text-red-900 sm:grid-cols-2">
            <div><dt className="inline text-red-700">Revoked on: </dt><dd className="inline font-medium">{fmtDateTime(r.revoked_at)}</dd></div>
            <div><dt className="inline text-red-700">Reason: </dt><dd className="inline font-medium">{r.reason_text || r.reason}</dd></div>
            {r.note && <div className="sm:col-span-2"><dt className="inline text-red-700">Note: </dt><dd className="inline">{r.note}</dd></div>}
          </dl>
        </div>
      )}
      {result.status !== 'not_found' && (
        <>
          <div className="grid gap-5 lg:grid-cols-5">
            {c && (
              <Card className="lg:col-span-3">
                <CardHeader icon={Award} title="Certificate" />
                <div className="px-5 py-5">
                  <p className="text-xs uppercase tracking-widest text-slate-400">This certifies that</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">{c.holder_name}</p>
                  <p className="mt-3 text-lg font-semibold text-brand-700">{c.title}</p>
                  {c.description && <p className="mt-1 text-sm text-slate-600">{c.description}</p>}
                  <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                    <Row icon={FileText} label="Type">{c.cred_type || '-'}</Row>
                    {c.grade && <Row icon={Award} label="Grade">{c.grade}</Row>}
                    {c.hours != null && c.hours !== '' && <Row icon={Clock} label="Hours">{c.hours}</Row>}
                    <Row icon={Calendar} label="Issued on">{fmtDate(c.issued_on)}</Row>
                    <Row icon={Calendar} label="Expires on">{c.expires_on ? fmtDate(c.expires_on) : 'No expiry'}</Row>
                  </dl>
                </div>
              </Card>
            )}
            {i && (
              <Card className={c ? 'lg:col-span-2' : 'lg:col-span-5'}>
                <CardHeader icon={Building2} title="Issued by" />
                <div className="space-y-3 px-5 py-5">
                  <div className="flex items-center gap-2"><p className="text-lg font-semibold text-slate-900">{i.name}</p>{i.active ? <BadgeCheck className="h-5 w-5 text-brand-600" title="Verified issuer" /> : null}</div>
                  <div>{i.active ? <Badge tone="brand"><BadgeCheck className="h-3.5 w-3.5" />Verified issuer</Badge> : <Badge tone="amber"><AlertTriangle className="h-3.5 w-3.5" />Issuer removed</Badge>}</div>
                  {i.website && <a href={i.website} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-sm text-brand-600 hover:underline"><Globe className="h-4 w-4" />{i.website.replace(/^https?:\/\//, '')}</a>}
                  <p className="break-all font-mono text-xs text-slate-500">{short(i.address, 10, 8)}</p>
                  <Link to="/issuers" className="no-print inline-block text-xs text-slate-500 hover:text-slate-800">See all verified issuers</Link>
                </div>
              </Card>
            )}
          </div>
          <ProofPanel proof={result.proof} />
        </>
      )}
      {result.human_id && result.status !== 'not_found' && <ShareBar result={result} />}
      <p className="text-center text-xs text-slate-400">Checked {fmtDateTime(result.checked_at)} via {result.method}. Verification reads the blockchain directly; no login required.</p>
    </div>
  )
}
