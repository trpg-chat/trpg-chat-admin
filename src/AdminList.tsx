import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api, ApiError, errorMessage } from './api'

type RequestResult<T> = { path: string; revision: number; data?: T; error?: string }

export function useAdminRequest<T>(path: string, invalidate: () => void) {
  const [result, setResult] = useState<RequestResult<T>>()
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api<T>(path, { signal: controller.signal })
      .then(data => {
        if (data === undefined) throw new Error('服务器未返回数据，请重试。')
        if (!controller.signal.aborted) setResult({ path, revision, data })
      })
      .catch(cause => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) invalidate()
        else setResult({ path, revision, error: errorMessage(cause) })
      })
    return () => controller.abort()
  }, [path, revision, invalidate])

  const current = result?.path === path && result.revision === revision ? result : undefined
  return { data: current?.data, error: current?.error, reload: () => setRevision(value => value + 1) }
}

const dayFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
const timeFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'medium', hour12: false })
export function AdminDate({ value, withTime = false }: { value: string; withTime?: boolean }) {
  const date = new Date(value)
  return <time dateTime={value}>{Number.isNaN(date.getTime()) ? value : (withTime ? timeFormat : dayFormat).format(date)}</time>
}

export function Pagination({ page, label, loaded, hasMore, change }: {
  page: number; label?: string; loaded: boolean; hasMore?: boolean; change: (page: number) => void
}) {
  return <footer className="pagination">
    <span>{label && `${label} · `}第 {page + 1} 页</span>
    <button type="button" className="icon-button" aria-label="上一页" disabled={!page || !loaded} onClick={() => change(page - 1)}><ChevronLeft size={18} /></button>
    <button type="button" className="icon-button" aria-label="下一页" disabled={!hasMore} onClick={() => change(page + 1)}><ChevronRight size={18} /></button>
  </footer>
}

export function RequestError({ error, retry }: { error: string; retry: () => void }) {
  return <div className="request-error">
    <p className="error" role="alert">{error}</p>
    <button type="button" className="secondary" onClick={retry}>重试</button>
  </div>
}
