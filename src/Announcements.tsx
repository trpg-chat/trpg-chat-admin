import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Megaphone, Plus, RefreshCw } from 'lucide-react'
import { api, ApiError, errorMessage } from './api'
import { Modal } from './Modal'

type Announcement = {
  id: number
  title: string
  body: string
  releaseVersion: string | null
  publishedAt: string
  expiresAt: string
  withdrawnAt: string | null
}
type Action = { type: 'edit' | 'preview' } | { type: 'withdraw'; item: Announcement }
const emptyDraft = { title: '', body: '', hours: '24', version: '' }

export function AnnouncementsPanel({ invalidate }: { invalidate: () => void }) {
  const [rows, setRows] = useState<Announcement[]>()
  const [revision, setRevision] = useState(0)
  const [pending, setPending] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const [draft, setDraft] = useState(emptyDraft)
  const historyHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoadError('')
    api<Announcement[]>('/admin/announcements', { signal: controller.signal })
      .then(next => { if (!controller.signal.aborted) setRows(next) })
      .catch(cause => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) invalidate()
        else setLoadError(errorMessage(cause))
      })
    return () => controller.abort()
  }, [revision, invalidate])

  function open(next: Action | null) {
    setError('')
    setAction(next)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!action || pending) return
    if (action.type === 'edit') {
      if (!draft.title.trim() || !draft.body.trim()) return
      open({ type: 'preview' })
      return
    }
    setPending(true)
    setError('')
    setNotice('')
    try {
      if (action.type === 'withdraw') {
        await api(`/admin/announcements/${action.item.id}`, { method: 'DELETE' })
        setNotice('通知已撤回。')
      } else {
        await api('/admin/announcements', { method: 'POST', body: JSON.stringify({
          title: draft.title.trim(), body: draft.body.trim(), durationHours: Number(draft.hours), releaseVersion: draft.version.trim(),
        }) })
        setNotice('全服通知已发布。')
        setDraft(emptyDraft)
      }
      setAction(null)
      setRevision(value => value + 1)
      requestAnimationFrame(() => historyHeading.current?.focus())
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) invalidate()
      else setError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  return <>
    {notice && <p className="notice" role="status">{notice}</p>}
    <section className="panel" aria-labelledby="history-title">
      <div className="toolbar">
        <h2 id="history-title" ref={historyHeading} tabIndex={-1}>发布记录</h2>
        <div className="toolbar-actions">
          <button className="icon-button" aria-label="刷新发布记录" title="刷新发布记录" onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} /></button>
          <button className="primary" onClick={() => open({ type: 'edit' })}><Plus size={16} />新建通知</button>
        </div>
      </div>
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {!loadError && !rows?.length && <div className="empty" role="status"><Megaphone size={26} /><p>{rows ? '暂无发布记录' : '正在加载…'}</p></div>}
      <ul className="announcement-history">
        {rows?.map(row => {
          const active = !row.withdrawnAt && new Date(row.expiresAt).getTime() > Date.now()
          return <li key={row.id}>
            <div className="announcement-heading">
              <strong>{row.title}</strong>
              <span className={active ? 'badge positive' : 'badge'}>{row.withdrawnAt ? '已撤回' : active ? '展示中' : '已到期'}</span>
            </div>
            <p>{row.body}</p>
            <div className="announcement-meta"><div>
              {row.releaseVersion && <small>关联版本 <b>{row.releaseVersion}</b></small>}
              <small>发布于 <time dateTime={row.publishedAt}>{new Date(row.publishedAt).toLocaleString('zh-CN')}</time></small>
              <small>{row.withdrawnAt ? '撤回于' : '截止至'} <time dateTime={row.withdrawnAt || row.expiresAt}>{new Date(row.withdrawnAt || row.expiresAt).toLocaleString('zh-CN')}</time></small>
            </div>
            {active && <button className="text-button" onClick={() => open({ type: 'withdraw', item: row })}>撤回</button>}
            </div>
          </li>
        })}
      </ul>
    </section>
    {action && <Modal title={action.type === 'withdraw' ? '撤回全服通知' : action.type === 'edit' ? '新建全服通知' : '确认发布通知'} close={() => open(null)} pending={pending}>
      <form key={action.type} className="dialog-form" onSubmit={submit}>
        <div className="dialog-body">
          {action.type === 'edit' ? <>
            <label>标题<input required maxLength={100} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
            <label>正文<textarea required maxLength={2000} rows={5} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
            <div className="announcement-fields">
              <label>显示时长（小时）<input type="number" min={1} max={168} required value={draft.hours} onChange={e => setDraft({ ...draft, hours: e.target.value })} /></label>
              <label>关联发布版本（选填）<input maxLength={64} placeholder="例如 0.2.0" value={draft.version} onChange={e => setDraft({ ...draft, version: e.target.value })} /></label>
            </div>
          </> : action.type === 'withdraw' ? <>
            <div className="target"><strong>{action.item.title}</strong>{action.item.releaseVersion && <small>关联版本 {action.item.releaseVersion}</small>}</div>
            <p>撤回后，这条通知将停止向所有跑团服务器的用户展示。</p>
          </> : <>
            <article className="announcement-preview"><h3>{draft.title.trim()}</h3><p>{draft.body.trim()}</p></article>
            <dl className="report-details">
              <dt>发布范围</dt><dd>所有跑团服务器的登录用户</dd>
              <dt>显示时长</dt><dd>{draft.hours} 小时</dd>
              {draft.version.trim() && <><dt>关联版本</dt><dd>{draft.version.trim()}</dd></>}
            </dl>
          </>}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer className="dialog-footer">
          <button type="button" className="secondary" disabled={pending} onClick={() => open(action.type === 'preview' ? { type: 'edit' } : null)}>{action.type === 'preview' ? '返回编辑' : '取消'}</button>
          <button className="primary" type="submit" disabled={pending || (action.type === 'edit' && (!draft.title.trim() || !draft.body.trim()))}>
            {pending ? '正在提交…' : action.type === 'edit' ? '预览通知' : action.type === 'preview' ? '发布全服通知' : '确认撤回'}
          </button>
        </footer>
      </form>
    </Modal>}
  </>
}
