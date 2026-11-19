import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, errorMessage } from './api'

type Announcement = {
  id: number
  title: string
  body: string
  releaseVersion: string | null
  publishedAt: string
  expiresAt: string
  withdrawnAt: string | null
}

export function AnnouncementsPanel({ invalidate }: { invalidate: () => void }) {
  const [rows, setRows] = useState<Announcement[]>([])
  const [revision, setRevision] = useState(0)
  const [pending, setPending] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api<Announcement[]>('/admin/announcements', { signal: controller.signal })
      .then((next) => { if (!controller.signal.aborted) setRows(next) })
      .catch((cause) => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) invalidate()
        else setError(errorMessage(cause))
      })
      .finally(() => { if (!controller.signal.aborted) setLoaded(true) })
    return () => controller.abort()
  }, [revision, invalidate])

  async function change(run: () => Promise<unknown>, message: string) {
    setPending(true)
    setError('')
    setNotice('')
    try {
      await run()
      setNotice(message)
      setRevision((value) => value + 1)
      return true
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) invalidate()
      else setError(errorMessage(cause))
      return false
    } finally {
      setPending(false)
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const published = await change(() => api('/admin/announcements', {
      method: 'POST', body: JSON.stringify({
        title: fields.get('title'), body: fields.get('body'),
        durationHours: Number(fields.get('hours')), releaseVersion: fields.get('version'),
      }),
    }), '全服通知已发布。')
    if (published) form.reset()
  }

  return <div className="panel announcement-panel">
    <h2>发布全服通知</h2>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <form onSubmit={publish}>
      <fieldset disabled={pending}>
        <label>标题<input name="title" required maxLength={100} /></label>
        <label>正文<textarea name="body" required maxLength={2000} rows={4} /></label>
        <div className="announcement-fields">
          <label>显示时长（小时）<input name="hours" type="number" min={1} max={168} defaultValue={24} required /></label>
          <label>关联发布版本（选填）<input name="version" maxLength={64} placeholder="例如 0.2.0" /></label>
        </div>
        <button className="primary" type="submit">发布全服通知</button>
      </fieldset>
    </form>
    <h2>发布记录</h2>
    {!rows.length && <p>{loaded ? '暂无记录。' : '正在加载…'}</p>}
    <ul className="announcement-history">
      {rows.map((row) => <li key={row.id}>
        <div>
          <strong>{row.title}</strong>
          {row.releaseVersion && <span> · {row.releaseVersion}</span>}
          <p>{row.body}</p>
          <small>{row.withdrawnAt ? '已撤回' : `截止 ${new Date(row.expiresAt).toLocaleString()}`}</small>
        </div>
        {!row.withdrawnAt && new Date(row.expiresAt).getTime() > Date.now() && <button
          className="secondary" disabled={pending} onClick={() => void change(
            () => api(`/admin/announcements/${row.id}`, { method: 'DELETE' }), '通知已撤回。',
          )}>撤回</button>}
      </li>)}
    </ul>
  </div>
}
