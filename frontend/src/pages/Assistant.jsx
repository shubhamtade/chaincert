import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Plus, Trash2, Send, Bot, User, ChevronDown, ChevronRight, Users, Brain, MessageSquare, X, Menu, Sparkles, ArrowLeft } from 'lucide-react'
import api, { errMsg } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, Select, Spinner } from '../components/ui'
import { cn } from '../lib/utils'
import { useToast } from '../context/ToastContext'

const KIND_TONE = { fact: 'blue', decision: 'brand', preference: 'green', todo: 'amber' }

function Md({ children }) {
  return <div className="md text-sm"><ReactMarkdown remarkPlugins={[remarkGfm]}>{children || ''}</ReactMarkdown></div>
}

function Trace({ trace, agents }) {
  const [open, setOpen] = useState(false)
  if (!trace?.length) return null
  const color = (id) => agents.find((a) => a.id === id)?.color || '#6366f1'
  const nSpec = trace.filter((t) => t.kind === 'specialist').length
  const kindLabel = { plan: 'Planning', specialist: 'Specialist', final: 'Final synthesis', direct: 'Direct answer' }
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600">
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}<Users className="h-3.5 w-3.5" />Team trace ({nSpec} specialist{nSpec === 1 ? '' : 's'} consulted · {trace.length} steps)
      </button>
      {open && (
        <div className="space-y-2 border-t border-slate-200 p-3">
          {trace.map((t, i) => (
            <div key={i} className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: color(t.agent_id) }} />
                <span className="text-sm font-semibold text-slate-900">{t.agent_name || t.agent_id}</span>
                {t.kind && <Badge tone="slate">{kindLabel[t.kind] || t.kind}</Badge>}
                {t.ms != null && <Badge tone="slate">{(t.ms / 1000).toFixed(1)}s</Badge>}
                {t.error && <Badge tone="red">failed</Badge>}
              </div>
              {t.task && <p className="mt-1 text-xs text-slate-500"><b>Task:</b> {t.task}</p>}
              {t.output && <div className="mt-2 max-h-56 overflow-auto rounded-lg bg-slate-50 p-2"><Md>{t.output}</Md></div>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Message({ m, agents }) {
  const isUser = m.role === 'user'
  const agent = agents.find((a) => a.id === m.agent_id)
  return (
    <div className={cn('msg-in flex gap-3', isUser && 'flex-row-reverse')}>
      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white', isUser ? 'bg-slate-700' : '')} style={!isUser ? { background: agent?.color || '#6366f1' } : undefined}>
        {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      </span>
      <div className={cn('min-w-0 max-w-[88%] rounded-2xl px-4 py-3', isUser ? 'bg-brand-600 text-white' : 'border border-slate-200 bg-white shadow-soft')}>
        {!isUser && <p className="mb-1 text-xs font-semibold" style={{ color: agent?.color || '#4f46e5' }}>{agent?.name || 'Assistant'}</p>}
        {isUser ? <p className="whitespace-pre-wrap text-sm">{m.content}</p> : <Md>{m.content}</Md>}
        {!isUser && <Trace trace={m.trace} agents={agents} />}
      </div>
    </div>
  )
}

function MemoryPanel({ agents, onChanged }) {
  const toast = useToast()
  const [sel, setSel] = useState(null)
  const [mems, setMems] = useState([])
  const [loading, setLoading] = useState(false)
  const [text, setText] = useState('')
  const [kind, setKind] = useState('fact')
  const [imp, setImp] = useState(3)

  const load = useCallback((id) => {
    setLoading(true)
    api.get(`/assistant/agents/${id}/memories`).then((r) => setMems(r.data)).catch((e) => toast.error(errMsg(e))).finally(() => setLoading(false))
  }, [toast])
  useEffect(() => { if (sel) load(sel) }, [sel, load, agents])

  const add = async () => {
    if (!text.trim()) return
    try { await api.post(`/assistant/agents/${sel}/memories`, { text, kind, importance: Number(imp) }); setText(''); load(sel); onChanged() } catch (e) { toast.error(errMsg(e)) }
  }
  const del = async (id) => { try { await api.delete(`/assistant/memories/${id}`); load(sel); onChanged() } catch (e) { toast.error(errMsg(e)) } }

  if (sel) {
    const a = agents.find((x) => x.id === sel)
    return (
      <div className="flex h-full flex-col">
        <button onClick={() => setSel(null)} className="mb-2 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><ArrowLeft className="h-3.5 w-3.5" />All agents</button>
        <div className="mb-3 flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: a?.color }} /><p className="font-semibold text-slate-900">{a?.name}</p></div>
        <div className="mb-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Teach this agent something..." className="h-16 w-full resize-none rounded-lg border border-slate-300 p-2 text-xs focus:border-brand-500 focus:outline-none" />
          <div className="flex gap-2">
            <select value={kind} onChange={(e) => setKind(e.target.value)} className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs"><option>fact</option><option>decision</option><option>preference</option><option>todo</option></select>
            <select value={imp} onChange={(e) => setImp(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>imp {n}</option>)}</select>
            <Button size="sm" onClick={add} disabled={!text.trim()}>Add</Button>
          </div>
        </div>
        <div className="-mr-1 flex-1 space-y-2 overflow-y-auto pr-1">
          {loading && <div className="flex justify-center py-4"><Spinner /></div>}
          {!loading && !mems.length && <p className="py-6 text-center text-xs text-slate-400">No memories yet. They grow as you chat.</p>}
          {mems.map((m) => (
            <div key={m.id} className="group rounded-xl border border-slate-200 bg-white p-2.5">
              <p className="text-xs text-slate-700">{m.text}</p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <Badge tone={KIND_TONE[m.kind] || 'slate'}>{m.kind}</Badge>
                <span className="text-[10px] text-slate-400">imp {m.importance} - {m.hits} hits</span>
                <button onClick={() => del(m.id)} className="ml-auto text-slate-300 hover:text-red-600" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {agents.map((a) => (
        <button key={a.id} onClick={() => setSel(a.id)} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-brand-300 hover:shadow-soft">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: a.color }}><Bot className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{a.name}</span><span className="block truncate text-xs text-slate-500">{a.title || a.description}</span></span>
          <Badge tone="brand"><Brain className="h-3 w-3" />{a.memory_count ?? 0}</Badge>
        </button>
      ))}
    </div>
  )
}

export default function Assistant() {
  const { user } = useAuth()
  const toast = useToast()
  const [agents, setAgents] = useState([])
  const [sessions, setSessions] = useState([])
  const [active, setActive] = useState(null)
  const [messages, setMessages] = useState([])
  const [mode, setMode] = useState('auto')
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [showSessions, setShowSessions] = useState(false)
  const [showPanel, setShowPanel] = useState(false)
  const endRef = useRef(null)

  const loadAgents = useCallback(() => api.get('/assistant/agents').then((r) => setAgents(r.data)).catch(() => {}), [])
  const loadSessions = useCallback(() => api.get('/assistant/sessions').then((r) => setSessions(r.data)).catch(() => {}), [])
  useEffect(() => { loadAgents(); loadSessions() }, [loadAgents, loadSessions])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages, sending])

  const open = async (id) => {
    setActive(id); setError(null); setShowSessions(false)
    try { const { data } = await api.get(`/assistant/sessions/${id}`); setMessages(data.messages) } catch (e) { toast.error(errMsg(e)) }
  }
  const newSession = () => { setActive(null); setMessages([]); setError(null); setShowSessions(false) }
  const delSession = async (id, e) => {
    e.stopPropagation()
    try { await api.delete(`/assistant/sessions/${id}`); if (active === id) newSession(); loadSessions() } catch (x) { toast.error(errMsg(x)) }
  }

  const send = async (e) => {
    e?.preventDefault()
    const content = input.trim()
    if (!content || sending) return
    setInput(''); setError(null); setSending(true)
    const tmp = { id: 'tmp-' + Date.now(), role: 'user', content }
    setMessages((m) => [...m, tmp])
    try {
      let sid = active
      if (!sid) { const { data } = await api.post('/assistant/sessions', {}); sid = data.id; setActive(sid) }
      const { data } = await api.post(`/assistant/sessions/${sid}/messages`, { content, mode })
      setMessages((m) => [...m.filter((x) => x.id !== tmp.id), data.user_message, data.assistant_message])
      loadSessions()
      setTimeout(loadAgents, 4000); setTimeout(loadAgents, 10000)
    } catch (x) {
      setError({ status: x.response?.status, text: errMsg(x) })
      setMessages((m) => m.filter((y) => y.id !== tmp.id)); setInput(content)
    } finally { setSending(false) }
  }

  const thinkingAgent = mode === 'auto' ? 'Senior Developer is coordinating the team' : `${agents.find((a) => a.id === mode)?.name || 'Agent'} is thinking`

  return (
    <div className="relative mx-auto flex h-full w-full max-w-[1600px] overflow-hidden">
      {/* Sessions */}
      <aside className={cn('absolute inset-y-0 left-0 z-30 w-72 shrink-0 border-r border-slate-200 bg-white p-3 transition-transform md:static md:translate-x-0', showSessions ? 'translate-x-0' : '-translate-x-full')}>
        <Button onClick={newSession} className="w-full"><Plus className="h-4 w-4" />New chat</Button>
        <div className="mt-3 space-y-1 overflow-y-auto" style={{ maxHeight: 'calc(100% - 3.5rem)' }}>
          {!sessions.length && <p className="px-2 py-6 text-center text-xs text-slate-400">No conversations yet</p>}
          {sessions.map((s) => (
            <div key={s.id} onClick={() => open(s.id)} className={cn('group flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm', active === s.id ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-100')}>
              <MessageSquare className="h-4 w-4 shrink-0 opacity-60" />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.title || 'New chat'}</span><span className="block text-[11px] text-slate-400">{s.message_count} messages</span></span>
              <button onClick={(e) => delSession(s.id, e)} className="text-slate-300 hover:text-red-600 md:opacity-0 md:group-hover:opacity-100"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      </aside>

      {/* Chat */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-slate-50">
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden" onClick={() => setShowSessions(!showSessions)}><Menu className="h-5 w-5" /></button>
          <Sparkles className="hidden h-5 w-5 text-brand-600 sm:block" />
          <span className="hidden font-semibold text-slate-900 sm:block">AI Dev Team</span>
          <div className="ml-auto flex items-center gap-2">
            <Select value={mode} onChange={(e) => setMode(e.target.value)} className="!py-1.5 sm:w-72">
              <option value="auto">Auto (Senior Dev leads team)</option>
              {agents.map((a) => <option key={a.id} value={a.id}>Talk to: {a.name}</option>)}
            </Select>
            <button className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setShowPanel(true)} title="Team & Memory"><Users className="h-5 w-5" /></button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain scroll-smooth p-4 sm:p-6">
          {!messages.length && !sending && (
            <div className="mx-auto mt-10 max-w-lg text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-white"><Bot className="h-7 w-7" /></span>
              <h2 className="mt-4 text-xl font-bold text-slate-900">Hi {user?.name?.split(' ')[0] || 'there'}, ask the team anything</h2>
              <p className="mt-1 text-sm text-slate-500">A Senior Developer coordinates specialists in contracts, backend, frontend, security, QA and DevOps - and remembers what you decide.</p>
              <div className="mt-5 grid gap-2 text-left text-sm">
                {['How does the certificate issue flow work end to end?', 'What security risks should we review before launch?', 'Suggest a testing plan for the registry contract'].map((q) => (
                  <button key={q} onClick={() => setInput(q)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-slate-700 hover:border-brand-300">{q}</button>))}
              </div>
            </div>
          )}
          {messages.map((m) => <Message key={m.id} m={m} agents={agents} />)}
          {sending && (
            <div className="msg-in flex items-center gap-3 text-sm text-slate-500"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-brand-600"><Bot className="h-4 w-4" /></span>
              <span className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-soft text-brand-600" role="status" aria-live="polite">
                <span className="dot-bounce" /><span className="dot-bounce" style={{ animationDelay: '.15s' }} /><span className="dot-bounce" style={{ animationDelay: '.3s' }} />
                <span className="ml-1 text-slate-500">{thinkingAgent}</span></span></div>
          )}
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p className="font-medium">{error.status === 502 ? 'The AI model could not be reached' : 'Message failed'}</p>
              <p className="mt-1">{error.text}</p>
              {error.status === 502 && (user?.role === 'admin'
                ? <p className="mt-2">Check the provider, model and API key in <Link to="/settings" className="font-medium underline">Settings</Link>.</p>
                : <p className="mt-2">Ask an administrator to check the LLM configuration in Settings.</p>)}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={send} className="shrink-0 border-t border-slate-200 bg-white p-3 sm:p-4">
          <div className="mx-auto flex max-w-3xl items-end gap-2">
            <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }}
              placeholder="Message the team... (Shift+Enter for a new line)" className="max-h-40 min-h-[44px] flex-1 resize-none rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
            <Button type="submit" disabled={!input.trim() || sending} className="h-11"><Send className="h-4 w-4" /></Button>
          </div>
        </form>
      </section>

      {/* Team panel */}
      <aside className={cn('absolute inset-y-0 right-0 z-30 w-80 border-l border-slate-200 bg-white p-4 transition-transform lg:static lg:translate-x-0', showPanel ? 'translate-x-0' : 'translate-x-full')}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-semibold text-slate-900"><Brain className="h-4 w-4 text-brand-600" />Team &amp; Memory</h3>
          <button className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden" onClick={() => setShowPanel(false)}><X className="h-5 w-5" /></button>
        </div>
        <div className="h-[calc(100%-2.5rem)] overflow-y-auto"><MemoryPanel agents={agents} onChanged={loadAgents} /></div>
      </aside>
      {(showSessions || showPanel) && <div className="absolute inset-0 z-20 bg-slate-900/30 lg:hidden" onClick={() => { setShowSessions(false); setShowPanel(false) }} />}
    </div>
  )
}
