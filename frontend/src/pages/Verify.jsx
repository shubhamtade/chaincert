import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ScanLine, Keyboard, FileUp, Search, ImageUp, Lock, Camera } from 'lucide-react'
import { keccak256 } from 'ethers'
import api, { errMsg } from '../lib/api'
import { Button, Card, ErrorBox, Input, Spinner, Tabs } from '../components/ui'
import ResultView from '../components/ResultView'

const ID_RE = /CC-\d{4}-[A-Z2-7]{6}/

export function parseVerifyTarget(text) {
  const m = (text || '').match(ID_RE)
  return m ? m[0] : null
}

function QrTab() {
  const nav = useNavigate()
  const [err, setErr] = useState('')
  const [active, setActive] = useState(false)
  const scanner = useRef(null)
  const fileRef = useRef(null)

  const handle = useCallback((text) => {
    const id = parseVerifyTarget(text)
    if (id) { nav(`/verify/${id}?method=qr`); return true }
    setErr('That QR code is not a ChainCert certificate.')
    return false
  }, [nav])

  const stop = useCallback(async () => {
    const s = scanner.current
    scanner.current = null
    if (s) { try { await s.stop() } catch { /* ignore */ } try { s.clear() } catch { /* ignore */ } }
    setActive(false)
  }, [])

  useEffect(() => () => { stop() }, [stop])

  const start = async () => {
    setErr('')
    try {
      const { Html5Qrcode } = await import('html5-qrcode')
      const s = new Html5Qrcode('qr-reader')
      scanner.current = s
      setActive(true)
      await s.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, (t) => { if (handle(t)) stop() }, () => {})
    } catch (e) {
      setActive(false)
      scanner.current = null
      setErr('Could not access the camera (' + (e?.message || e) + '). Allow camera permission, or upload a photo of the QR code instead.')
    }
  }

  const scanFile = async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    setErr('')
    try {
      const { Html5Qrcode } = await import('html5-qrcode')
      const s = new Html5Qrcode('qr-file-holder')
      const text = await s.scanFile(f, false)
      handle(text)
    } catch { setErr('No QR code found in that image. Try a clearer photo.') }
    e.target.value = ''
  }

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl bg-slate-900">
        <div id="qr-reader" className="w-full" style={{ minHeight: active ? 280 : 0 }} />
        {!active && (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center text-slate-300">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10"><Camera className="h-8 w-8" /></span>
            <p className="text-sm">Point your camera at the QR code on the certificate</p>
            <Button onClick={start}><ScanLine className="h-4 w-4" />Start camera</Button>
          </div>
        )}
      </div>
      {active && <Button variant="secondary" onClick={stop} className="w-full">Stop camera</Button>}
      <div id="qr-file-holder" className="hidden" />
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={scanFile} />
      <Button variant="secondary" className="w-full" onClick={() => fileRef.current?.click()}><ImageUp className="h-4 w-4" />Or upload a QR image / screenshot</Button>
      <ErrorBox>{err}</ErrorBox>
    </div>
  )
}

function IdTab() {
  const nav = useNavigate()
  const [v, setV] = useState('')
  const go = (e) => {
    e.preventDefault()
    const id = parseVerifyTarget(v.toUpperCase()) || v.trim()
    if (id) nav(`/verify/${encodeURIComponent(id)}?method=id`)
  }
  return (
    <form onSubmit={go} className="space-y-4">
      <Input label="Certificate ID" placeholder="CC-2026-ABC234" value={v} onChange={(e) => setV(e.target.value)} className="font-mono text-base" autoFocus hint="You can also paste the full verification link." />
      <Button type="submit" size="lg" className="w-full" disabled={!v.trim()}><Search className="h-4 w-4" />Verify certificate</Button>
    </form>
  )
}

function PdfTab() {
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState(null)
  const [fname, setFname] = useState('')
  const ref = useRef(null)

  const process = async (file) => {
    if (!file) return
    setErr(''); setRes(null); setBusy(true); setFname(file.name)
    try {
      const buf = await file.arrayBuffer()
      const bytes = new Uint8Array(buf)
      const file_hash = keccak256(bytes)
      let text = ''
      try { text = new TextDecoder('latin1').decode(bytes) } catch { /* ignore */ }
      const human_id = (text.match(ID_RE) || [])[0] || (file.name.match(ID_RE) || [])[0] || undefined
      const { data } = await api.post('/verify/file', { file_hash, human_id })
      setRes(data)
    } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); process(e.dataTransfer.files?.[0]) }}
        onClick={() => ref.current?.click()}
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${drag ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-slate-50 hover:border-brand-400'}`}
      >
        {busy ? <Spinner className="h-8 w-8" /> : <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-brand-600"><FileUp className="h-7 w-7" /></span>}
        <p className="font-medium text-slate-800">{busy ? 'Hashing and checking...' : fname || 'Drop the certificate PDF here, or click to choose'}</p>
        <p className="flex items-center gap-1.5 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" />The file never leaves your device - only its fingerprint is checked.</p>
        <input ref={ref} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { process(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      <ErrorBox>{err}</ErrorBox>
      {res && <div className="pt-2"><ResultView result={res} /></div>}
    </div>
  )
}

export default function Verify() {
  const [sp] = useSearchParams()
  const [tab, setTab] = useState(sp.get('tab') || 'id')
  const tabs = [
    { id: 'qr', label: 'Scan QR', icon: ScanLine },
    { id: 'id', label: 'Enter ID', icon: Keyboard },
    { id: 'pdf', label: 'Upload PDF', icon: FileUp },
  ]
  return (
    <div className="bg-gradient-to-b from-brand-50/60 to-transparent">
      <div className={`container-x py-8 sm:py-14 ${tab === 'pdf' ? 'max-w-3xl' : 'max-w-xl'}`}>
        <div className="mb-6 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Verify a certificate</h1>
          <p className="mt-2 text-slate-500">Instant, wallet-free verification straight from the blockchain.</p>
        </div>
        <Card className="p-4 sm:p-6">
          <Tabs tabs={tabs} value={tab} onChange={setTab} className="mb-5" />
          {tab === 'qr' && <QrTab />}
          {tab === 'id' && <IdTab />}
          {tab === 'pdf' && <PdfTab />}
        </Card>
      </div>
    </div>
  )
}
