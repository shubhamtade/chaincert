import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { ShieldCheck, Download, ExternalLink, CheckCircle2, Plus } from 'lucide-react'
import api, { errMsg } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { Button, Card, CardHeader, CopyButton, ErrorBox, Input, PageHeader, Select, Textarea } from '../../components/ui'
import { TxStepper } from '../../components/CertParts'
import { fmtDate } from '../../lib/utils'

const TYPES = ['Course completion', 'Degree', 'Diploma', 'Workshop', 'Achievement', 'Membership', 'License']
const today = () => new Date().toISOString().slice(0, 10)
const EMPTY = { holder_name: '', holder_email: '', title: '', cred_type: TYPES[0], grade: '', hours: '', description: '', issued_on: today(), expires_on: '' }

function Preview({ f, issuer, qr, id }) {
  return (
    <div className="aspect-[1.414/1] w-full overflow-hidden rounded-2xl border-4 border-double border-brand-200 bg-gradient-to-br from-white to-brand-50 p-4 shadow-soft sm:p-6">
      <div className="flex h-full flex-col items-center justify-between text-center">
        <div>
          <p className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.25em] text-brand-600 sm:text-xs"><ShieldCheck className="h-3.5 w-3.5" />{issuer || 'Your institution'}</p>
          <h3 className="mt-1 font-serif text-lg font-bold text-slate-900 sm:text-2xl">Certificate of {f.cred_type === 'Degree' ? 'Degree' : 'Achievement'}</h3>
        </div>
        <div>
          <p className="text-[10px] text-slate-500 sm:text-xs">This is to certify that</p>
          <p className="font-serif text-xl font-bold text-brand-700 sm:text-3xl">{f.holder_name || 'Holder name'}</p>
          <p className="mt-1 text-[10px] text-slate-500 sm:text-xs">has successfully completed</p>
          <p className="text-sm font-semibold text-slate-900 sm:text-lg">{f.title || 'Certificate title'}</p>
          <p className="mt-1 text-[10px] text-slate-500 sm:text-xs">{[f.grade && `Grade: ${f.grade}`, f.hours && `${f.hours} hours`].filter(Boolean).join('  -  ')}</p>
        </div>
        <div className="flex w-full items-end justify-between text-left text-[9px] text-slate-500 sm:text-xs">
          <div><p>Issued {fmtDate(f.issued_on)}</p>{f.expires_on && <p>Expires {fmtDate(f.expires_on)}</p>}<p className="font-mono">{id || 'CC-YYYY-XXXXXX'}</p></div>
          {qr ? <img src={qr} alt="QR" className="h-12 w-12 sm:h-16 sm:w-16" /> : <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-slate-300 text-[8px] sm:h-16 sm:w-16">QR</div>}
        </div>
      </div>
    </div>
  )
}

export default function Issue() {
  const { user } = useAuth()
  const [f, setF] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [steps, setSteps] = useState(null)
  const [done, setDone] = useState(null)
  const [qr, setQr] = useState('')
  const [instName, setInstName] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const idleSteps = useMemo(() => ['Generate ID', 'Render PDF', 'Pin PDF', 'Hash metadata', 'Pin metadata', 'On-chain issue', 'Save'].map((name) => ({ name, status: 'pending' })), [])

  useEffect(() => {
    if (user?.issuer_address) api.get(`/issuers/${user.issuer_address}`).then((r) => setInstName(r.data?.name || '')).catch(() => {})
  }, [user?.issuer_address])

  useEffect(() => {
    if (done) QRCode.toDataURL(done.verify_url || `${window.location.origin}/verify/${done.human_id}`, { margin: 1, width: 240 }).then(setQr).catch(() => {})
  }, [done])

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true); setDone(null); setSteps(idleSteps.map((s, i) => ({ ...s, status: i === 0 ? 'running' : 'pending' })))
    try {
      const body = { ...f, hours: f.hours === '' ? null : parseInt(f.hours, 10), expires_on: f.expires_on || null, privacy_mode: 'public' }
      const { data } = await api.post('/certificates', body)
      setSteps(data.steps || [])
      setDone(data)
    } catch (x) {
      setErr(errMsg(x)); setSteps((s) => s && s.map((y) => (y.status === 'running' ? { ...y, status: 'error' } : y)))
    } finally { setBusy(false) }
  }

  const reset = () => { setF({ ...EMPTY, issued_on: today() }); setDone(null); setSteps(null); setQr(''); setErr('') }

  return (
    <div className="container-x py-8">
      <PageHeader title="Issue a certificate" subtitle="Fill in the details; the certificate is minted on-chain, gas-free." action={<Button as={Link} to="/app/bulk" variant="secondary">Bulk upload</Button>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          {!done ? (
            <Card>
              <CardHeader title="Certificate details" />
              <form onSubmit={submit} className="space-y-4 p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label="Holder name" required value={f.holder_name} onChange={set('holder_name')} />
                  <Input label="Holder email" type="email" required value={f.holder_email} onChange={set('holder_email')} />
                </div>
                <Input label="Title" required placeholder="Full-Stack Web Development" value={f.title} onChange={set('title')} />
                <div className="grid gap-4 sm:grid-cols-3">
                  <Select label="Type" value={f.cred_type} onChange={set('cred_type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</Select>
                  <Input label="Grade" placeholder="A+ / Distinction" value={f.grade} onChange={set('grade')} />
                  <Input label="Hours" type="number" min="0" value={f.hours} onChange={set('hours')} />
                </div>
                <Textarea label="Description" value={f.description} onChange={set('description')} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label="Issued on" type="date" required value={f.issued_on} onChange={set('issued_on')} />
                  <Input label="Expires on" type="date" min={f.issued_on} value={f.expires_on} onChange={set('expires_on')} hint="Leave blank for no expiry." />
                </div>
                <ErrorBox>{err}</ErrorBox>
                <Button type="submit" size="lg" loading={busy} className="w-full"><ShieldCheck className="h-4 w-4" />Issue on blockchain</Button>
              </form>
            </Card>
          ) : (
            <Card className="border-emerald-200">
              <div className="p-6 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
                <h2 className="mt-2 text-xl font-bold text-slate-900">Certificate issued</h2>
                <p className="font-mono text-sm text-slate-600">{done.human_id}</p>
                {qr && <img src={qr} alt="Verification QR" className="mx-auto mt-4 h-40 w-40 rounded-xl border border-slate-200 p-2" />}
                <div className="mx-auto mt-4 flex max-w-sm items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-left text-xs">
                  <span className="truncate font-mono">{done.verify_url}</span><CopyButton text={done.verify_url} />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-left text-xs mx-auto max-w-sm">
                  <span className="truncate font-mono">tx {done.tx_hash}</span><CopyButton text={done.tx_hash || ''} />
                </div>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Button as="a" href={done.pdf_url} target="_blank" rel="noreferrer"><Download className="h-4 w-4" />Download PDF</Button>
                  <Button as={Link} to={`/verify/${done.human_id}`} variant="secondary"><ExternalLink className="h-4 w-4" />Open verify page</Button>
                  <Button variant="soft" onClick={reset}><Plus className="h-4 w-4" />Issue another</Button>
                </div>
              </div>
            </Card>
          )}
          {steps && <Card><CardHeader title="Progress" /><div className="p-4"><TxStepper steps={steps} running={busy} /></div></Card>}
        </div>
        <div className="lg:sticky lg:top-24 lg:self-start">
          <p className="mb-2 text-sm font-medium text-slate-500">Live preview</p>
          <Preview f={f} issuer={instName} qr={qr} id={done?.human_id} />
          <p className="mt-2 text-xs text-slate-400">Approximation - the final PDF is generated by the server.</p>
        </div>
      </div>
    </div>
  )
}
