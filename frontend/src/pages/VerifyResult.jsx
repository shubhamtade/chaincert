import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import api, { errMsg } from '../lib/api'
import ResultView from '../components/ResultView'
import { ErrorBox, PageLoader } from '../components/ui'

export default function VerifyResultPage() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const method = sp.get('method') || 'id'
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    setRes(null); setErr('')
    api.get(`/verify/${encodeURIComponent(id)}`, { params: { method } })
      .then((r) => setRes(r.data))
      .catch((e) => setErr(errMsg(e)))
  }, [id, method])

  return (
    <div className="container-x max-w-4xl py-8 sm:py-10">
      <Link to="/verify" className="no-print mb-5 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" />Verify another</Link>
      {!res && !err && <PageLoader text="Checking the blockchain..." />}
      <ErrorBox>{err}</ErrorBox>
      {res && <ResultView result={res} />}
    </div>
  )
}
