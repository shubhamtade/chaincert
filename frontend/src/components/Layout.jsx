import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ShieldCheck, Menu, X, LogOut, ChevronDown, Server, Cpu } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import api from '../lib/api'
import { cn } from '../lib/utils'
import { Badge } from './ui'

export function Logo({ className }) {
  return (
    <Link to="/" className={cn('flex items-center gap-2 font-bold tracking-tight', className)}>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-sm"><ShieldCheck className="h-5 w-5" /></span>
      <span className="text-lg text-slate-900">Chain<span className="text-brand-600">Cert</span></span>
    </Link>
  )
}

function ChainBadge() {
  const [h, setH] = useState(null)
  useEffect(() => { api.get('/health').then((r) => setH(r.data)).catch(() => setH({ error: true })) }, [])
  if (!h) return null
  if (h.error) return <Badge tone="red"><span className="h-1.5 w-1.5 rounded-full bg-red-500" />API offline</Badge>
  const c = h.chain || {}
  const label = c.mode === 'evm' ? 'Hardhat local chain' : 'Simulated chain'
  return (
    <Badge tone={c.mode === 'evm' ? 'green' : 'amber'} className="whitespace-nowrap">
      <span className={cn('h-1.5 w-1.5 rounded-full', c.mode === 'evm' ? 'bg-emerald-500' : 'bg-amber-500')} />
      <Server className="h-3 w-3" />{label}
    </Badge>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const loc = useLocation()
  const nav = useNavigate()
  const fullApp = loc.pathname.startsWith('/assistant')
  useEffect(() => { setOpen(false); setMenu(false); window.scrollTo(0, 0) }, [loc.pathname])

  const links = [
    { to: '/verify', label: 'Verify' },
    { to: '/issuers', label: 'Issuers' },
    ...(!user ? [{ to: '/apply', label: 'For institutions' }] : []),
    ...(user?.role === 'issuer' ? [{ to: '/app', label: 'Dashboard' }] : []),
    ...(user?.role === 'admin' ? [{ to: '/admin', label: 'Admin' }] : []),
    ...(user ? [{ to: '/assistant', label: 'AI Assistant' }] : []),
    ...(user?.role === 'admin' ? [{ to: '/settings', label: 'Settings' }] : []),
  ]
  const lc = ({ isActive }) => cn('rounded-lg px-3 py-2 text-sm font-medium transition', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900')

  return (
    <div className={cn('flex flex-col', fullApp ? 'h-screen h-[100dvh] overflow-hidden' : 'min-h-screen')}>
      <header className="no-print sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="container-x flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Logo />
            <nav className="hidden items-center gap-1 lg:flex">
              {links.map((l) => <NavLink key={l.to} to={l.to} end={l.to === '/app'} className={lc}>{l.label}</NavLink>)}
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:block"><ChainBadge /></div>
            {user ? (
              <div className="relative">
                <button onClick={() => setMenu(!menu)} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-sm hover:bg-slate-50" aria-haspopup="menu" aria-expanded={menu}>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-600 text-xs font-semibold text-white">{(user.name || user.email)[0].toUpperCase()}</span>
                  <span className="hidden max-w-[120px] truncate font-medium text-slate-700 sm:block">{user.name || user.email}</span>
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                </button>
                {menu && (
                  <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                    <div className="px-3 py-2"><p className="truncate text-sm font-medium text-slate-900">{user.name}</p><p className="truncate text-xs text-slate-500">{user.email}</p><Badge tone="brand" className="mt-1.5 capitalize">{user.role}</Badge></div>
                    <button onClick={() => { logout(); nav('/') }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" />Log out</button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="hidden rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 sm:block">Log in</Link>
            )}
            <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
          </div>
        </div>
        {open && (
          <div className="border-t border-slate-100 bg-white px-4 pb-4 pt-2 lg:hidden">
            <div className="flex flex-col gap-1">
              {links.map((l) => <NavLink key={l.to} to={l.to} end={l.to === '/app'} className={lc}>{l.label}</NavLink>)}
              {!user && <NavLink to="/login" className={lc}>Log in</NavLink>}
            </div>
            <div className="mt-3"><ChainBadge /></div>
          </div>
        )}
      </header>
      <main key={loc.pathname} className={cn('page-in flex-1', fullApp && 'min-h-0 overflow-hidden')}><Outlet /></main>
      {!fullApp && <footer className="no-print border-t border-slate-200 bg-white">
        <div className="container-x flex flex-col items-center justify-between gap-3 py-8 text-sm text-slate-500 sm:flex-row">
          <div className="flex items-center gap-2"><Logo /><span className="hidden sm:inline">- verifiable credentials on the blockchain</span></div>
          <div className="flex items-center gap-5"><Link to="/verify" className="hover:text-slate-900">Verify</Link><Link to="/issuers" className="hover:text-slate-900">Issuers</Link><Link to="/apply" className="hover:text-slate-900">Apply</Link>
            <span className="flex items-center gap-1"><Cpu className="h-3.5 w-3.5" />Demo build</span></div>
        </div>
      </footer>}
    </div>
  )
}
