import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { LogIn } from 'lucide-react'
import { errMsg } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { Button, Card, ErrorBox, Input } from '../components/ui'

export default function Login() {
  const { login } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const u = await login(email, password)
      nav(loc.state?.from || (u.role === 'admin' ? '/admin' : '/app'), { replace: true })
    } catch (x) { setErr(errMsg(x)) } finally { setBusy(false) }
  }

  return (
    <div className="container-x max-w-md py-16">
      <div className="mb-6 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-white"><LogIn className="h-7 w-7" /></span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">Welcome back</h1>
        <p className="mt-1 text-slate-500">Log in to issue and manage certificates.</p>
      </div>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <Input label="Email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <ErrorBox>{err}</ErrorBox>
          <Button type="submit" size="lg" loading={busy} className="w-full">Log in</Button>
        </form>
      </Card>
      <p className="mt-4 text-center text-sm text-slate-500">Not an issuer yet? <Link to="/apply" className="font-medium text-brand-600 hover:underline">Apply here</Link></p>
    </div>
  )
}
