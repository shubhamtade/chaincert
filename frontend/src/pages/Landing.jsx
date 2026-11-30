import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShieldCheck, QrCode, Search, FilePlus2, Link2, Fingerprint, Zap, Lock, Globe2, Sparkles, ArrowRight, BadgeCheck, Building2, Bot } from 'lucide-react'
import api from '../lib/api'
import { Button } from '../components/ui'
import { CountUp, FadeItem, Stagger } from '../components/fx'

function Stat({ value, label }) {
  return (
    <FadeItem whileHover={{ y: -4, scale: 1.03 }} className="rounded-2xl border border-white/60 bg-white/70 p-5 text-center shadow-soft backdrop-blur transition-shadow hover:shadow-xl">
      <p className="text-3xl font-extrabold text-slate-900"><CountUp value={value} /></p>
      <p className="mt-1 text-sm text-slate-500">{label}</p>
    </FadeItem>
  )
}

export default function Landing() {
  const nav = useNavigate()
  const [id, setId] = useState('')
  const [stats, setStats] = useState(null)
  useEffect(() => { api.get('/stats').then((r) => setStats(r.data)).catch(() => {}) }, [])

  const go = (e) => { e.preventDefault(); if (id.trim()) nav(`/verify/${encodeURIComponent(id.trim())}`) }

  const steps = [
    { icon: FilePlus2, title: 'Issue', text: 'An approved institution issues a certificate. A PDF with a QR code is generated and its fingerprint is recorded on-chain.' },
    { icon: QrCode, title: 'Share', text: 'The holder shares the PDF, a link or the QR code with employers, schools or anyone who needs proof.' },
    { icon: ShieldCheck, title: 'Verify', text: 'Anyone scans, enters the ID or drops the PDF. The result comes straight from the blockchain in seconds.' },
  ]
  const features = [
    { icon: Fingerprint, title: 'Tamper-proof', text: 'Any change to the certificate or its file breaks the cryptographic hash and is flagged instantly.' },
    { icon: Zap, title: 'No wallet needed', text: 'Verifiers just scan or paste an ID. Issuers pay no gas - ChainCert handles transactions for you.' },
    { icon: BadgeCheck, title: 'Verified issuers', text: 'Only institutions approved by the registry admin can issue, and revoked issuers are flagged.' },
    { icon: Lock, title: 'Privacy first', text: 'Uploaded PDFs are hashed in your browser. They never leave your device.' },
    { icon: Globe2, title: 'Open and portable', text: 'Metadata is stored on IPFS and anchored on-chain, so proof outlives any single website.' },
    { icon: Bot, title: 'AI dev assistant', text: 'A team of AI specialists with persistent memory helps your team extend and operate the platform.' },
  ]

  return (
    <div>
      <section className="relative overflow-hidden bg-gradient-to-br from-brand-50 via-white to-violet-50">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-96 w-[48rem] -translate-x-1/2"><div className="blob h-full w-full rounded-full bg-gradient-to-r from-brand-200/60 to-violet-200/60 blur-3xl" /></div>
        <div className="blob blob-b pointer-events-none absolute -left-24 top-40 h-72 w-72 rounded-full bg-sky-200/40 blur-3xl" />
        <div className="blob blob-c pointer-events-none absolute -right-20 top-10 h-80 w-80 rounded-full bg-fuchsia-200/40 blur-3xl" />
        <Stagger className="container-x relative py-16 text-center sm:py-24">
          <FadeItem><span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white/80 px-3.5 py-1 text-xs font-medium text-brand-700 shadow-sm"><Sparkles className="h-3.5 w-3.5" />Blockchain-verified credentials</span></FadeItem>
          <FadeItem as="h1" className="mx-auto mt-5 max-w-3xl text-4xl font-extrabold tracking-tight text-slate-900 sm:text-6xl">
            Certificates that <span className="bg-gradient-to-r from-brand-600 to-violet-600 bg-clip-text text-transparent">can't be faked</span>
          </FadeItem>
          <FadeItem as="p" className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">Issue tamper-proof certificates and let anyone verify them in seconds - scan a QR, enter an ID or drop a PDF. No wallet, no sign-up.</FadeItem>
          <FadeItem><form onSubmit={go} className="mx-auto mt-8 flex max-w-xl flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg sm:flex-row">
            <div className="flex flex-1 items-center gap-2 px-3"><Search className="h-5 w-5 text-slate-400" />
              <input value={id} onChange={(e) => setId(e.target.value)} placeholder="Enter certificate ID, e.g. CC-2026-ABC234" className="w-full bg-transparent py-3 font-mono text-sm outline-none placeholder:font-sans" /></div>
            <Button type="submit" size="lg" disabled={!id.trim()}>Verify</Button>
          </form></FadeItem>
          <FadeItem className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Button as={Link} to="/verify" variant="secondary"><QrCode className="h-4 w-4" />Scan QR or upload PDF</Button>
            <Button as={Link} to="/apply" variant="ghost">For institutions <ArrowRight className="h-4 w-4" /></Button>
          </FadeItem>
          <Stagger className="mx-auto mt-12 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat value={stats?.issued} label="Certificates issued" />
            <Stat value={stats?.verified} label="Verifications" />
            <Stat value={stats?.revoked} label="Revoked" />
            <Stat value={stats?.issuers} label="Verified issuers" />
          </Stagger>
        </Stagger>
      </section>

      <section className="container-x py-16 sm:py-20">
        <div className="text-center"><h2 className="text-3xl font-bold tracking-tight text-slate-900">How it works</h2><p className="mt-2 text-slate-500">Three steps from issuance to trust.</p></div>
        <Stagger inView className="mt-10 grid gap-5 md:grid-cols-3">
          {steps.map((s, i) => (
            <FadeItem key={s.title} whileHover={{ y: -6 }} className="card group relative p-6 transition-shadow hover:shadow-xl">
              <span className="absolute right-5 top-5 text-5xl font-black text-slate-100">{i + 1}</span>
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6"><s.icon className="h-6 w-6" /></span>
              <h3 className="mt-4 text-lg font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{s.text}</p>
            </FadeItem>
          ))}
        </Stagger>
      </section>

      <section className="bg-white py-16 sm:py-20">
        <div className="container-x">
          <div className="text-center"><h2 className="text-3xl font-bold tracking-tight text-slate-900">Built for trust</h2><p className="mt-2 text-slate-500">Everything an institution and a verifier needs.</p></div>
          <Stagger inView className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <FadeItem key={f.title} whileHover={{ y: -4 }} className="group rounded-2xl border border-slate-200 bg-white p-6 transition-colors hover:border-brand-300 hover:bg-gradient-to-br hover:from-white hover:to-brand-50/60 hover:shadow-lg">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 transition-all duration-300 group-hover:bg-gradient-to-br group-hover:from-brand-500 group-hover:to-violet-600 group-hover:text-white"><f.icon className="h-5 w-5" /></span>
                <h3 className="mt-3 font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{f.text}</p>
              </FadeItem>
            ))}
          </Stagger>
        </div>
      </section>

      <section className="container-x py-16">
        <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 to-violet-700 p-8 text-center text-white shadow-xl sm:p-14">
          <Link2 className="mx-auto h-8 w-8 opacity-80" />
          <h2 className="mt-3 text-3xl font-bold">Ready to issue credentials people can trust?</h2>
          <p className="mx-auto mt-2 max-w-xl text-brand-100">Apply as an institution - once approved, issue single or bulk certificates in minutes.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/apply" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 font-medium text-brand-700 hover:bg-brand-50"><Building2 className="h-5 w-5" />Become an issuer</Link>
            <Link to="/verify" className="inline-flex items-center gap-2 rounded-xl border border-white/40 px-6 py-3 font-medium text-white hover:bg-white/10"><ShieldCheck className="h-5 w-5" />Verify a certificate</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
