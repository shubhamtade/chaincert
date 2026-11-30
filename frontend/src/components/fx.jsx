import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { cn } from '../lib/utils'

export const prefersReduced = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Animated number that counts up from 0 to `value`. */
export function CountUp({ value, duration = 1100, className }) {
  const n = Number(value)
  const valid = Number.isFinite(n)
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!valid) return undefined
    if (prefersReduced() || n === 0) { setV(n); return undefined }
    let raf
    const t0 = performance.now()
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / duration)
      setV(Math.round(n * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [n, valid, duration])
  if (!valid) return <span className={className}>-</span>
  return <span className={className}>{v.toLocaleString()}</span>
}

const container = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } } }
const item = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } } }

/** Stagger container: children should be <FadeItem>. */
export function Stagger({ children, className, inView = false, ...p }) {
  const anim = inView ? { whileInView: 'show', viewport: { once: true, margin: '-60px' } } : { animate: 'show' }
  return <motion.div variants={container} initial="hidden" {...anim} className={className} {...p}>{children}</motion.div>
}
export function FadeItem({ children, className, as = 'div', ...p }) {
  const M = motion[as] || motion.div
  return <M variants={item} className={className} {...p}>{children}</M>
}

export function Skeleton({ className }) {
  return <div className={cn('skeleton rounded-xl', className)} />
}

/** Pulsing "live" dot. */
export function LiveDot({ tone = 'emerald', className }) {
  const c = tone === 'amber' ? 'bg-amber-500' : tone === 'red' ? 'bg-red-500' : 'bg-emerald-500'
  return (
    <span className={cn('relative inline-flex h-2.5 w-2.5', className)}>
      <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', c)} />
      <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', c)} />
    </span>
  )
}

/** Gradient KPI card with count-up, glow and hover lift. */
export function KpiCard({ icon: Icon, label, value, grad, glow, hint }) {
  return (
    <FadeItem whileHover={{ y: -4 }}
      className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-soft transition-shadow hover:shadow-xl">
      <div className={cn('pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-20 blur-2xl transition-opacity group-hover:opacity-40', glow)} />
      <span className={cn('relative flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md', grad)}><Icon className="h-5 w-5" /></span>
      <p className="relative mt-4 text-3xl font-bold tracking-tight text-slate-900"><CountUp value={value ?? 0} /></p>
      <p className="relative text-sm text-slate-500">{label}</p>
      {hint && <p className="relative mt-1 text-xs text-slate-400">{hint}</p>}
    </FadeItem>
  )
}

/** Simple animated SVG area chart. data: [{label, full, value}] */
export function AreaChart({ data, height = 180 }) {
  const ref = useRef(null)
  const [hover, setHover] = useState(null)
  const W = 600, H = height, P = { l: 28, r: 10, t: 12, b: 22 }
  const max = Math.max(1, ...data.map((d) => d.value))
  const niceMax = max <= 4 ? 4 : Math.ceil(max / 4) * 4
  const iw = W - P.l - P.r, ih = H - P.t - P.b
  const x = (i) => P.l + (data.length < 2 ? iw / 2 : (i * iw) / (data.length - 1))
  const y = (v) => P.t + ih - (v / niceMax) * ih
  const pts = data.map((d, i) => [x(i), y(d.value)])
  let line = ''
  pts.forEach((p, i) => {
    if (i === 0) { line = `M${p[0]},${p[1]}`; return }
    const q = pts[i - 1], cx = (q[0] + p[0]) / 2
    line += ` C${cx},${q[1]} ${cx},${p[1]} ${p[0]},${p[1]}`
  })
  const area = pts.length ? `${line} L${pts[pts.length - 1][0]},${P.t + ih} L${pts[0][0]},${P.t + ih} Z` : ''
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t)).filter((t, i, a) => a.indexOf(t) === i)
  const onMove = (e) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || !data.length) return
    const px = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(((px - P.l) / iw) * (data.length - 1))
    setHover(Math.max(0, Math.min(data.length - 1, i)))
  }
  const step = Math.ceil(data.length / 7)
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Certificates issued over time" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="ac-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity=".35" /><stop offset="100%" stopColor="#6366f1" stopOpacity="0" /></linearGradient>
          <linearGradient id="ac-line" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#6366f1" /><stop offset="100%" stopColor="#8b5cf6" /></linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeDasharray="3 4" /><text x={P.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#94a3b8">{t}</text></g>
        ))}
        {data.map((d, i) => (i % step === 0 || i === data.length - 1) && <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="#94a3b8">{d.label}</text>)}
        {area && <path d={area} fill="url(#ac-fill)" className="chart-fade" />}
        {line && <path d={line} fill="none" stroke="url(#ac-line)" strokeWidth="3" strokeLinecap="round" pathLength="1" className="chart-draw" />}
        {hover != null && data[hover] && (
          <g><line x1={x(hover)} x2={x(hover)} y1={P.t} y2={P.t + ih} stroke="#c7d2fe" /><circle cx={x(hover)} cy={y(data[hover].value)} r="5" fill="#fff" stroke="#6366f1" strokeWidth="3" /></g>
        )}
      </svg>
      {hover != null && data[hover] && (
        <div className="pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-xs text-white shadow-lg" style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}>
          <b>{data[hover].value}</b> issued - {data[hover].full || data[hover].label}
        </div>
      )}
    </div>
  )
}

/** Animated SVG donut. segments: [{label,value,color}] */
export function Donut({ segments, size = 160, center }) {
  const total = segments.reduce((a, s) => a + s.value, 0)
  const r = 54, C = 2 * Math.PI * r
  let acc = 0
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" role="img" aria-label="Certificate status breakdown">
        <circle cx="70" cy="70" r={r} fill="none" stroke="#f1f5f9" strokeWidth="16" />
        {total > 0 && segments.filter((s) => s.value > 0).map((s) => {
          const len = (s.value / total) * C
          const el = (
            <circle key={s.label} cx="70" cy="70" r={r} fill="none" stroke={s.color} strokeWidth="16"
              strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-acc} className="donut-seg" />
          )
          acc += len
          return el
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{center}</div>
    </div>
  )
}
