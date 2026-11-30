export const cn = (...a) => a.filter(Boolean).join(' ')

export const short = (s, a = 8, b = 6) => (!s ? '' : s.length <= a + b + 3 ? s : `${s.slice(0, a)}...${s.slice(-b)}`)

export function fmtDate(d) {
  if (!d) return '-'
  const dt = typeof d === 'number' ? new Date(d * 1000) : new Date(d)
  if (isNaN(dt)) return String(d)
  return dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}
export function fmtDateTime(d) {
  if (!d) return '-'
  const dt = typeof d === 'number' ? new Date(d * 1000) : new Date(d)
  if (isNaN(dt)) return String(d)
  return dt.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export const STATUS = {
  valid: { label: 'Valid', tone: 'green' },
  revoked: { label: 'Revoked', tone: 'red' },
  tampered: { label: 'Tampered', tone: 'red' },
  expired: { label: 'Expired', tone: 'amber' },
  issuer_inactive: { label: 'Issuer removed', tone: 'amber' },
  not_found: { label: 'Not found', tone: 'slate' },
}

export const verifyUrl = (id) => `${window.location.origin}/verify/${id}`

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
