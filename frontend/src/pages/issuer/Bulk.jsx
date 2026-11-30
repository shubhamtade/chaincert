import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileSpreadsheet, UploadCloud } from 'lucide-react'
import api, { errMsg } from '../../lib/api'
import { Badge, Button, Card, CardHeader, ErrorBox, PageHeader, Table } from '../../components/ui'
import { downloadBlob } from '../../lib/utils'
import { useToast } from '../../context/ToastContext'

export default function Bulk() {
  const toast = useToast()
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [drag, setDrag] = useState(false)
  const ref = useRef(null)

  const template = async () => {
    try { const r = await api.get('/certificates/bulk/template', { responseType: 'blob' }); downloadBlob(r.data, 'chaincert-bulk-template.csv') } catch (e) { toast.error(errMsg(e)) }
  }
  const upload = async () => {
    setBusy(true); setErr(''); setRes(null)
    try {
      const fd = new FormData(); fd.append('file', file)
      const { data } = await api.post('/certificates/bulk', fd)
      setRes(data)
      toast.success(`${data.issued?.length || 0} certificates issued`)
    } catch (e) { setErr(errMsg(e)) } finally { setBusy(false) }
  }

  return (
    <div className="container-x py-8">
      <PageHeader title="Bulk issue" subtitle="Upload a CSV to issue many certificates at once." action={<Button variant="secondary" onClick={template}><Download className="h-4 w-4" />Download template</Button>} />
      <Card className="p-5">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); setFile(e.dataTransfer.files?.[0] || null) }}
          onClick={() => ref.current?.click()}
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center ${drag ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-slate-50 hover:border-brand-400'}`}>
          {file ? <FileSpreadsheet className="h-10 w-10 text-brand-600" /> : <UploadCloud className="h-10 w-10 text-slate-400" />}
          <p className="font-medium text-slate-800">{file ? file.name : 'Drop your CSV here or click to browse'}</p>
          <p className="text-xs text-slate-500">Columns: holder_name, holder_email, title, cred_type, grade, hours, description, issued_on, expires_on</p>
          <input ref={ref} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </div>
        <div className="mt-4 space-y-3">
          <ErrorBox>{err}</ErrorBox>
          <Button size="lg" loading={busy} disabled={!file} onClick={upload} className="w-full sm:w-auto">Issue certificates</Button>
          {busy && <p className="text-sm text-slate-500">Issuing on-chain, this may take a moment...</p>}
        </div>
      </Card>
      {res && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Issued" action={<Badge tone="green">{res.issued?.length || 0}</Badge>} />
            <Table empty="Nothing issued" rows={res.issued} columns={[
              { key: 'human_id', header: 'ID', render: (r) => <Link className="font-mono text-xs text-brand-600 hover:underline" to={`/app/certificates/${r.human_id}`}>{r.human_id}</Link> },
              { key: 'holder_name', header: 'Holder' },
              { key: 'title', header: 'Title', className: 'hidden sm:table-cell' },
            ]} />
          </Card>
          <Card>
            <CardHeader title="Errors" action={<Badge tone={res.errors?.length ? 'red' : 'slate'}>{res.errors?.length || 0}</Badge>} />
            <Table empty="No errors" rows={(res.errors || []).map((e, i) => ({ ...e, id: i }))} columns={[
              { key: 'row', header: 'Row' }, { key: 'error', header: 'Error', render: (r) => <span className="text-red-700">{r.error}</span> },
            ]} />
          </Card>
        </div>
      )}
    </div>
  )
}
