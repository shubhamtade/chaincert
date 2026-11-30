import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import { useAuth } from './context/AuthContext'
import { PageLoader } from './components/ui'
import Landing from './pages/Landing'
import Verify from './pages/Verify'
import VerifyResultPage from './pages/VerifyResult'
import Issuers from './pages/Issuers'
import Apply from './pages/Apply'
import Login from './pages/Login'

const Dashboard = lazy(() => import('./pages/issuer/Dashboard'))
const Issue = lazy(() => import('./pages/issuer/Issue'))
const Bulk = lazy(() => import('./pages/issuer/Bulk'))
const Certificates = lazy(() => import('./pages/issuer/Certificates'))
const CertificateDetail = lazy(() => import('./pages/issuer/CertificateDetail'))
const Admin = lazy(() => import('./pages/Admin'))
const Assistant = lazy(() => import('./pages/Assistant'))
const Settings = lazy(() => import('./pages/Settings'))

function Guard({ role, children }) {
  const { user, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <PageLoader />
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />
  if (role && user.role !== role) return <Navigate to={user.role === 'admin' ? '/admin' : '/app'} replace />
  return children
}

const NotFound = () => (
  <div className="container-x py-24 text-center"><h1 className="text-4xl font-bold text-slate-900">404</h1><p className="mt-2 text-slate-500">That page does not exist.</p></div>
)

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/verify" element={<Verify />} />
          <Route path="/verify/:id" element={<VerifyResultPage />} />
          <Route path="/issuers" element={<Issuers />} />
          <Route path="/apply" element={<Apply />} />
          <Route path="/login" element={<Login />} />
          <Route path="/app" element={<Guard role="issuer"><Dashboard /></Guard>} />
          <Route path="/app/issue" element={<Guard role="issuer"><Issue /></Guard>} />
          <Route path="/app/bulk" element={<Guard role="issuer"><Bulk /></Guard>} />
          <Route path="/app/certificates" element={<Guard role="issuer"><Certificates /></Guard>} />
          <Route path="/app/certificates/:id" element={<Guard role="issuer"><CertificateDetail /></Guard>} />
          <Route path="/admin" element={<Guard role="admin"><Admin /></Guard>} />
          <Route path="/settings" element={<Guard role="admin"><Settings /></Guard>} />
          <Route path="/assistant" element={<Guard><Assistant /></Guard>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
