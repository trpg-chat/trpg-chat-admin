import { useState } from 'react'
import { Download, MessageSquare, RefreshCw } from 'lucide-react'
import { ApiError, errorMessage, exportFeedback } from './api'
import type { Id, Page } from './api'
import { AdminDate, Pagination, RequestError, useAdminRequest } from './AdminList'

const feedbackTypes = { bug: '功能问题', suggestion: '功能建议', other: '其他' }

type FeedbackRow = {
  id: Id
  userId: Id
  type: keyof typeof feedbackTypes
  title: string
  description: string
  contact: string | null
  submittedAt: string
}

export function FeedbackPanel({ invalidate }: { invalidate: () => void }) {
  const [page, setPage] = useState(0)
  const { data, error: loadError, reload } = useAdminRequest<Page<FeedbackRow>>(`/admin/feedback?page=${page}`, invalidate)
  const [pending, setPending] = useState(false)
  const [downloadError, setDownloadError] = useState('')

  async function download() {
    setPending(true)
    setDownloadError('')
    try {
      const url = URL.createObjectURL(await exportFeedback())
      const link = document.createElement('a')
      link.href = url
      link.download = 'feedback.csv'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) invalidate()
      else setDownloadError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  return <section className="panel" aria-labelledby="feedback-list-title">
    <div className="toolbar">
      <h2 id="feedback-list-title">反馈记录</h2>
      <div className="toolbar-actions">
        <button type="button" className="icon-button" aria-label="刷新反馈记录" title="刷新反馈记录"
          onClick={() => {
            if (page) setPage(0)
            else reload()
          }}><RefreshCw size={16} aria-hidden="true" /></button>
        <button className="primary" type="button" disabled={pending} onClick={download}>
          <Download size={17} aria-hidden="true" /> {pending ? '正在导出…' : '导出 CSV'}
        </button>
      </div>
    </div>
    {downloadError && <p className="error" role="alert">{downloadError}</p>}
    {loadError ? <RequestError error={loadError} retry={reload} />
      : !data || !data.items.length ? <div className="empty" role="status"><MessageSquare size={24} aria-hidden="true" />
          <p>{!data ? '正在读取反馈…' : '暂无反馈记录'}</p>
        </div>
      : <ol className="feedback-list" aria-label="反馈记录，最新提交在前">
          {data.items.map(row => <li key={row.id}>
            <div className="feedback-heading"><span className="badge">{feedbackTypes[row.type] ?? row.type}</span><h3>{row.title}</h3></div>
            <p className="feedback-description">{row.description}</p>
            <div className="feedback-meta">
              <span>提交于 <AdminDate value={row.submittedAt} withTime /></span>
              <span>用户 #{row.userId}</span>
              {row.contact && <span>联系方式 {row.contact}</span>}
            </div>
          </li>)}
        </ol>}
    {(page > 0 || Boolean(data?.items.length)) && <Pagination page={page} loaded={Boolean(data) || Boolean(loadError)}
      hasMore={data?.hasMore} change={setPage} label={data && `本页 ${data.items.length} 条`} />}
  </section>
}
