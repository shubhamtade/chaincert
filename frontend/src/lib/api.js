import axios from 'axios'

export const TOKEN_KEY = 'cc_token'

const api = axios.create({ baseURL: '/api/v1', timeout: 200000 })

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem(TOKEN_KEY)
  if (t) cfg.headers.Authorization = `Bearer ${t}`
  return cfg
})

api.interceptors.response.use(
  (r) => r,
  (err) => {
    const url = err.config?.url || ''
    if (err.response?.status === 401 && !url.includes('/auth/login') && localStorage.getItem(TOKEN_KEY)) {
      localStorage.removeItem(TOKEN_KEY)
      window.dispatchEvent(new Event('cc-logout'))
    }
    return Promise.reject(err)
  }
)

export function errMsg(e, fallback = 'Something went wrong') {
  const d = e?.response?.data?.detail
  if (typeof d === 'string') return d
  if (Array.isArray(d)) return d.map((x) => x.msg || JSON.stringify(x)).join('; ')
  if (!e?.response && e?.message) return 'Cannot reach the server. Is the backend running? (' + e.message + ')'
  return e?.message || fallback
}

export default api
