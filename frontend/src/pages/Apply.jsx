import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Building2 } from 'lucide-react'
import api, { errMsg } from '../lib/api'
import { Button, Card, ErrorBox, Input, Textarea } from '../components/ui'

export default function Apply() {
  const [f, setF] = useState({ org_name: '', contact_name: '', email: '', website: '', note: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await api.post('/issuers/requests', f); setDone(true) } catch (x) { setErr(errMsg(x)) } finally { setBusy(false) }
  }

  if (done) return (
    <div className="container-x max-w-xl py-16">
      <Card className="p-8 text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
        <h1 className="mt-4 text-2xl font-bold text-slate-900">Application submitted</h1>
        <p className="mt-2 text-slate-600">An administrator will review your request. Once approved, log in with the email and password you just chose to start issuing.</p>
        <Button as={Link} to="/login" className="mt-6">Go to login</Button>
      </Card>
    </div>
  )

  return (
    <div className="container-x max-w-2xl py-10">
      <div className="mb-6 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-white"><Building2 className="h-7 w-7" /></span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">Become an issuer</h1>
        <p className="mt-1 text-slate-500">Apply to issue verifiable certificates as an institution. No crypto wallet needed.</p>
      </div>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Organisation name" required value={f.org_name} onChange={set('org_name')} />
            <Input label="Contact person" required value={f.contact_name} onChange={set('contact_name')} />
            <Input label="Work email" type="email" required value={f.email} onChange={set('email')} />
            <Input label="Website" type="url" placeholder="https://" value={f.website} onChange={set('website')} />
          </div>
          <Textarea label="About your organisation" placeholder="What kind of certificates will you issue?" value={f.note} onChange={set('note')} />
          <Input label="Choose a password" type="password" required minLength={6} value={f.password} onChange={set('password')} hint="You will use this with your email to log in once approved." />
          <ErrorBox>{err}</ErrorBox>
          <Button type="submit" size="lg" loading={busy} className="w-full">Submit application</Button>
        </form>
      </Card>
    </div>
  )
}
