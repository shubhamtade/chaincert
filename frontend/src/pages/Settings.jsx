import { useEffect, useState } from 'react'
import { Cpu, Zap, KeyRound, Trash2, Save, RefreshCw, CheckCircle2, XCircle } from 'lucide-react'
import api, { errMsg } from '../lib/api'
import { Badge, Button, Card, CardHeader, ErrorBox, Input, PageHeader, PageLoader } from '../components/ui'
import { useToast } from '../context/ToastContext'

const PROVIDERS = [
  { id: 'nvidia', name: 'NVIDIA NIM', desc: 'Hosted models via build.nvidia.com' },
  { id: 'ollama', name: 'Ollama', desc: 'Local models on your machine' },
  { id: 'vllm', name: 'vLLM', desc: 'Self-hosted OpenAI-compatible server' },
  { id: 'custom', name: 'Custom', desc: 'Any OpenAI-compatible endpoint' },
]

export default function Settings() {
  const toast = useToast()
  const [cfg, setCfg] = useState(null)
  const [f, setF] = useState(null)
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState([])
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [test, setTest] = useState(null)

  const hydrate = (d) => {
    setCfg(d)
    setF({ provider: d.provider, base_url: d.base_url, model: d.model, temperature: d.temperature ?? 0.4, max_tokens: d.max_tokens ?? 2048 })
  }
  useEffect(() => { api.get('/settings/llm').then((r) => hydrate(r.data)).catch((e) => setErr(errMsg(e))) }, [])

  if (err && !cfg) return <div className="container-x py-10"><ErrorBox>{err}</ErrorBox></div>
  if (!cfg || !f) return <PageLoader />

  const pick = (id) => {
    const p = cfg.presets?.[id] || {}
    setF({ ...f, provider: id, base_url: p.base_url ?? f.base_url, model: p.model ?? '' })
    setModels([]); setTest(null)
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const needsKey = cfg.presets?.[f.provider]?.needs_key
  const body = (extra = {}) => ({ ...f, temperature: Number(f.temperature), max_tokens: Number(f.max_tokens), ...(apiKey ? { api_key: apiKey } : {}), ...extra })

  const fetchModels = async () => {
    setBusy('m')
    try { const { data } = await api.get('/settings/llm/models', { params: { provider: f.provider, base_url: f.base_url } }); setModels(data.models || []); toast.success(`${data.models?.length || 0} models found`) }
    catch (e) { toast.error(errMsg(e)) } finally { setBusy('') }
  }
  const runTest = async () => {
    setBusy('t'); setTest(null)
    try { const { data } = await api.post('/settings/llm/test', body()); setTest(data) } catch (e) { setTest({ ok: false, error: errMsg(e) }) } finally { setBusy('') }
  }
  const save = async (extra) => {
    setBusy('s')
    try { const { data } = await api.put('/settings/llm', body(extra)); hydrate(data); setApiKey(''); toast.success('Settings saved') } catch (e) { toast.error(errMsg(e)) } finally { setBusy('') }
  }

  const keyHint = cfg.api_key_set ? `key set (source: ${cfg.api_key_source}) - leave empty to keep` : needsKey ? 'No key set - required for this provider' : 'Optional'

  return (
    <div className="container-x max-w-4xl py-8">
      <PageHeader title="LLM settings" subtitle="Choose the model that powers the AI development team." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PROVIDERS.map((p) => (
          <button key={p.id} onClick={() => pick(p.id)} className={`rounded-2xl border p-4 text-left transition ${f.provider === p.id ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500/20' : 'border-slate-200 bg-white hover:border-brand-300'}`}>
            <Cpu className={`h-5 w-5 ${f.provider === p.id ? 'text-brand-600' : 'text-slate-400'}`} />
            <p className="mt-2 font-semibold text-slate-900">{p.name}</p><p className="text-xs text-slate-500">{p.desc}</p>
          </button>
        ))}
      </div>
      <Card className="mt-6">
        <CardHeader title="Connection" icon={Zap} />
        <div className="space-y-4 p-5">
          <Input label="Base URL" value={f.base_url} onChange={set('base_url')} placeholder="https://.../v1" />
          <div>
            <span className="label">Model</span>
            <div className="flex gap-2">
              <input list="llm-models" value={f.model} onChange={set('model')} placeholder="model name" className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
              <Button variant="secondary" loading={busy === 'm'} onClick={fetchModels} className="shrink-0"><RefreshCw className="h-4 w-4" />Fetch models</Button>
            </div>
            <datalist id="llm-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
            {models.length > 0 && <p className="mt-1 text-xs text-slate-500">{models.length} models available - start typing to filter.</p>}
          </div>
          <div>
            <Input label="API key" type="password" autoComplete="new-password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={keyHint} />
            <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500"><KeyRound className="h-3.5 w-3.5" />{keyHint}
              {cfg.api_key_set && cfg.api_key_source === 'db' && <button onClick={() => save({ api_key: '__clear__' })} className="inline-flex items-center gap-1 font-medium text-red-600 hover:underline"><Trash2 className="h-3 w-3" />Clear stored key</button>}
              {cfg.api_key_set && cfg.api_key_source !== 'db' && <button onClick={() => save({ api_key: '__clear__' })} className="font-medium text-red-600 hover:underline">Clear stored key</button>}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block"><span className="label">Temperature: {Number(f.temperature).toFixed(2)}</span>
              <input type="range" min="0" max="1.5" step="0.05" value={f.temperature} onChange={set('temperature')} className="w-full accent-brand-600" /></label>
            <Input label="Max tokens" type="number" min="64" max="32768" value={f.max_tokens} onChange={set('max_tokens')} />
          </div>
          {test && (
            <div className={`rounded-xl border p-3 text-sm ${test.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
              <p className="flex items-center gap-2 font-medium">{test.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}{test.ok ? 'Connection successful' : 'Connection failed'}{test.latency_ms != null && <Badge tone="slate">{test.latency_ms} ms</Badge>}</p>
              <p className="mt-1 whitespace-pre-wrap break-words">{test.ok ? test.reply : test.error}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <Button variant="secondary" loading={busy === 't'} onClick={runTest}><Zap className="h-4 w-4" />Test connection</Button>
            <Button loading={busy === 's'} onClick={() => save()}><Save className="h-4 w-4" />Save settings</Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
