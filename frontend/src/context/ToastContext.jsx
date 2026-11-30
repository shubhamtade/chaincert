import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, XCircle, Info, X } from 'lucide-react'

const Ctx = createContext(null)
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((message, type = 'info') => {
    const id = Math.random().toString(36).slice(2)
    setItems((l) => [...l, { id, message, type }])
    setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), 4500)
  }, [])
  const toast = {
    success: (m) => push(m, 'success'),
    error: (m) => push(m, 'error'),
    info: (m) => push(m, 'info'),
  }
  const icon = { success: <CheckCircle2 className="h-5 w-5 text-emerald-600" />, error: <XCircle className="h-5 w-5 text-red-600" />, info: <Info className="h-5 w-5 text-brand-600" /> }
  return (
    <Ctx.Provider value={toast}>
      {children}
      <div className="no-print fixed bottom-4 right-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} role={t.type === 'error' ? 'alert' : 'status'} className={`toast-in relative flex items-start gap-3 overflow-hidden rounded-xl border bg-white/95 p-3 pl-4 shadow-xl backdrop-blur ${t.type === 'success' ? 'border-emerald-200' : t.type === 'error' ? 'border-red-200' : 'border-brand-200'}`}>
            <span className={`absolute inset-y-0 left-0 w-1 ${t.type === 'success' ? 'bg-emerald-500' : t.type === 'error' ? 'bg-red-500' : 'bg-brand-500'}`} />
            {icon[t.type]}
            <p className="flex-1 text-sm text-slate-700">{t.message}</p>
            <button onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))} aria-label="Dismiss" className="text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>
            <span className={`absolute bottom-0 left-0 h-0.5 w-full origin-left ${t.type === 'success' ? 'bg-emerald-400' : t.type === 'error' ? 'bg-red-400' : 'bg-brand-400'}`} style={{ animation: 'toast-bar 4.5s linear forwards' }} />
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
