import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronLeft, ChevronRight, CircleAlert, Layers3, RefreshCw, Search } from 'lucide-react'
import { api, ApiError, errorMessage } from './api'
import type { Page, ServerAudit, ServerChannel, ServerDetails, ServerMember, ServerRow } from './api'
import { Modal } from './Modal'

export const serverAuditActions: Record<string, string> = {
  RENAME_SERVER: '修改服务器名称', TRANSFER_SERVER_OWNERSHIP: '移交服主',
  DISABLE_SERVER: '停用服务器', ENABLE_SERVER: '恢复服务器',
}

const statuses = { '': '全部状态', ACTIVE: '运营中', DISABLED: '已停用' }
const sorts = { recent: '最新创建', members: '成员最多', oldest: '最早创建' }
const roles = { OWNER: '服主', ADMIN: '管理员', MEMBER: '成员' }
const tabs = { overview: '概览', members: '成员', channels: '频道', audit: '操作记录' }
type DetailTab = keyof typeof tabs
type Operation = 'rename' | 'transfer' | 'disable' | 'enable'

const operations = {
  rename: { title: '修改服务器名称', confirmation: '保存名称', impact: '新名称将显示在聊天端的服务器列表。', success: '服务器名称已修改。' },
  transfer: { title: '移交服主', confirmation: '确认移交', impact: '新服主将获得服务器所有者权限，原服主将成为管理员。', success: '服主已移交。' },
  disable: { title: '停用服务器', confirmation: '确认停用', impact: '停用后，成员将无法访问此服务器。', success: '服务器已停用。' },
  enable: { title: '恢复服务器', confirmation: '确认恢复', impact: '恢复后，成员可按原有权限访问此服务器。', success: '服务器已恢复。' },
}

type Invalidate = () => void
type ServerPage = Page<ServerRow> & { total: number }
type RequestResult<T> = { path: string; revision: number; data?: T; error?: string }

function useServerRequest<T>(path: string, invalidate: Invalidate) {
  const [result, setResult] = useState<RequestResult<T>>()
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api<T>(path, { signal: controller.signal })
      .then(data => {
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
function ServerDate({ value, withTime = false }: { value: string; withTime?: boolean }) {
  const date = new Date(value)
  return <time dateTime={value}>{Number.isNaN(date.getTime()) ? value : (withTime ? timeFormat : dayFormat).format(date)}</time>
}

function ServerStatus({ disabled }: { disabled: boolean }) {
  return <span className={`badge ${disabled ? 'restricted' : 'positive'}`}>{disabled ? '已停用' : '运营中'}</span>
}

function Pagination({ page, label, loaded, hasMore, change }: {
  page: number; label?: string; loaded: boolean; hasMore?: boolean; change: (page: number) => void
}) {
  return <footer className="pagination">
    <span>{label && `${label} · `}第 {page + 1} 页</span>
    <button type="button" className="icon-button" aria-label="上一页" disabled={!page || !loaded} onClick={() => change(page - 1)}><ChevronLeft size={18} /></button>
    <button type="button" className="icon-button" aria-label="下一页" disabled={!hasMore} onClick={() => change(page + 1)}><ChevronRight size={18} /></button>
  </footer>
}

function RequestError({ error, retry }: { error: string; retry: () => void }) {
  return <div className="server-request-error">
    <p className="error" role="alert">{error}</p>
    <button type="button" className="secondary" onClick={retry}>重试</button>
  </div>
}

export function ServerManagementPanel({ invalidate, focusHeading }: { invalidate: Invalidate; focusHeading: () => void }) {
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('recent')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<ServerRow | null>(null)
  const [notice, setNotice] = useState('')
  const params = new URLSearchParams({ q: query, status, sort, page: String(page) })
  const { data, error, reload } = useServerRequest<ServerPage>(`/admin/servers?${params}`, invalidate)

  useEffect(() => {
    if (data && page > 0 && !data.items.length) setPage(page - 1)
  }, [data, page])

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(0)
    setQuery(draft.trim())
  }

  function saved(message: string) {
    setSelected(null)
    setNotice(message)
    reload()
    requestAnimationFrame(focusHeading)
  }

  return <>
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="panel">
      <div className="toolbar server-toolbar">
        <form className="search" onSubmit={search}>
          <Search size={17} aria-hidden="true" />
          <input type="search" aria-label="搜索服务器" placeholder="搜索服务器名称、服主或 ID"
            maxLength={100} value={draft} onChange={event => setDraft(event.target.value)} />
          <button type="submit" className="secondary">搜索</button>
        </form>
        <div className="toolbar-actions">
          <select aria-label="筛选服务器状态" value={status} onChange={event => { setStatus(event.target.value); setPage(0) }}>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="服务器排序" value={sort} onChange={event => { setSort(event.target.value); setPage(0) }}>
            {Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button className="icon-button" aria-label="刷新列表" title="刷新列表" onClick={reload}><RefreshCw size={16} /></button>
        </div>
      </div>
      {error ? <RequestError error={error} retry={reload} /> : <table className="ledger server-ledger" aria-label="服务器列表" role="table">
        <thead><tr>{['服务器', '服主', '成员 / 频道', '创建时间', '状态', '操作'].map(label =>
          <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>
          {!data?.items.length && <tr><td colSpan={6} className="empty-cell"><div className="empty" role="status">
            <Layers3 size={26} /><p>{data ? '没有符合条件的服务器' : '正在加载…'}</p>
          </div></td></tr>}
          {data?.items.map(server => <tr key={server.id}>
            <td><strong>{server.name}</strong><small>#{server.id}</small></td>
            <td data-label="服主">{server.ownerName}<small>#{server.ownerId}</small></td>
            <td data-label="成员 / 频道"><span className="server-count">{server.memberCount} / {server.channelCount}</span></td>
            <td data-label="创建时间"><ServerDate value={server.createdAt} /></td>
            <td><ServerStatus disabled={server.disabled} /></td>
            <td><button className="text-button" aria-label={`查看服务器 ${server.name} #${server.id} 的详情`}
              onClick={() => { setSelected(server); setNotice('') }}>查看详情 <ChevronRight size={16} /></button></td>
          </tr>)}
        </tbody>
      </table>}
      <Pagination page={page} label={data && `共 ${data.total} 个服务器`} loaded={Boolean(data) || Boolean(error)}
        hasMore={data?.hasMore} change={setPage} />
    </div>
    {selected && <ServerManagementDialog target={selected} close={() => setSelected(null)} saved={saved} invalidate={invalidate} />}
  </>
}

function MemberDirectory({ path, invalidate, chosen, choose }: {
  path: string; invalidate: Invalidate; chosen?: ServerMember | null; choose?: (member: ServerMember) => void
}) {
  const [search, setSearch] = useState({ query: '', page: 0 })
  const [draft, setDraft] = useState('')
  const { query, page } = search
  const params = new URLSearchParams({ q: query, page: String(page) })
  const { data, error, reload } = useServerRequest<Page<ServerMember>>(`${path}/members?${params}`, invalidate)

  useEffect(() => {
    const next = draft.trim()
    if (next === query) return
    const timer = window.setTimeout(() => setSearch({ query: next, page: 0 }), 250)
    return () => window.clearTimeout(timer)
  }, [draft, query])

  return <div className="server-directory">
    <label>{choose ? '查找新服主' : '搜索成员'}
      <input type="search" placeholder="成员昵称或账号 ID" maxLength={100} value={draft}
        onChange={event => setDraft(event.target.value)} onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            const next = draft.trim()
            if (next !== query) setSearch({ query: next, page: 0 })
          }
        }} />
    </label>
    {error ? <RequestError error={error} retry={reload} />
      : !data?.items.length ? <p className="user-help" role="status">{data ? '没有符合条件的成员' : '正在加载成员…'}</p>
      : <ul className="server-records">
        {data.items.map(member => <li key={member.id}>
          <div><strong>{member.name}</strong><small>账号 #{member.id} · {roles[member.role]}{member.banned && ' · 已封禁'}</small></div>
          {choose && member.role !== 'OWNER' && !member.banned && <button type="button" className="secondary"
            aria-label={`选择 ${member.name} #${member.id}`} aria-pressed={chosen?.id === member.id}
            onClick={() => choose(member)}>{chosen?.id === member.id ? '已选' : '选择'}</button>}
        </li>)}
      </ul>}
    {(page > 0 || data?.hasMore) && <Pagination page={page} loaded={Boolean(data) || Boolean(error)}
      hasMore={data?.hasMore} change={next => setSearch({ query, page: next })} />}
  </div>
}

function ServerRecords({ path, kind, invalidate }: { path: string; kind: 'channels' | 'audit'; invalidate: Invalidate }) {
  const [page, setPage] = useState(0)
  const { data, error, reload } = useServerRequest<Page<ServerChannel | ServerAudit>>(`${path}/${kind}?page=${page}`, invalidate)
  const label = kind === 'channels' ? '频道' : '操作记录'
  return <>
    {error ? <RequestError error={error} retry={reload} />
      : !data?.items.length ? <p className="user-help" role="status">{data ? `暂无${label}` : `正在加载${label}…`}</p>
      : <ul className="server-records">
        {data.items.map(record => <li key={record.id}>
          {'privateChannel' in record ? <div>
            <strong># {record.name}</strong>
            <small>{record.categoryName || '未分类'} · {record.privateChannel ? '私密' : '公开'} · {record.archived ? '已归档' : '活跃'}</small>
          </div> : <div>
            <strong>{serverAuditActions[record.action] || record.action}</strong>
            <small>{record.actorName} · <ServerDate value={record.createdAt} withTime /></small>
            <p className="server-audit-reason">{record.reason}</p>
          </div>}
        </li>)}
      </ul>}
    {(page > 0 || data?.hasMore) && <Pagination page={page} loaded={Boolean(data) || Boolean(error)} hasMore={data?.hasMore} change={setPage} />}
  </>
}

function ServerManagementDialog({ target, close, saved, invalidate }: {
  target: ServerRow; close: () => void; saved: (message: string) => void; invalidate: Invalidate
}) {
  const path = `/admin/servers/${target.id}`
  const { data, error, reload } = useServerRequest<ServerDetails>(path, invalidate)
  const [tab, setTab] = useState<DetailTab>('overview')
  const [operation, setOperation] = useState<Operation | null>(null)
  const [member, setMember] = useState<ServerMember | null>(null)
  const [pending, setPending] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const active = operation && operations[operation]
  const summary = data ?? target

  function chooseOperation(next: Operation | null) {
    setOperation(next)
    setMember(null)
    setSubmitError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!operation || !data || pending || !active) return
    const form = new FormData(event.currentTarget)
    const reason = String(form.get('reason') ?? '').trim()
    const name = String(form.get('name') ?? '').trim()
    if (!reason || (operation === 'rename' && !name)) {
      setSubmitError(!reason ? '请填写操作原因。' : '请填写新名称。')
      return
    }
    if (operation === 'transfer' && !member) return
    const request = operation === 'rename' ? { suffix: '/name', body: { name, reason } }
      : operation === 'transfer' ? { suffix: '/owner', body: { expectedOwnerId: data.ownerId, newOwnerId: member?.id, reason } }
      : { suffix: '', body: { disabled: operation === 'disable', reason } }

    setPending(true)
    setSubmitError('')
    try {
      await api(path + request.suffix, { method: 'PATCH', body: JSON.stringify(request.body) })
      saved(active.success)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) invalidate()
      else setSubmitError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  const identity = <div className="target server-target">
    <div><strong>{summary.name}</strong><small>服务器 #{summary.id}</small></div>
    <ServerStatus disabled={summary.disabled} />
  </div>

  return <Modal title={active ? active.title : '服务器详情'} close={close} pending={pending}>
    {active ? <form className="dialog-form" onSubmit={submit}>
      <div className="dialog-body">
        {identity}
        <p className="impact"><CircleAlert size={15} />{active.impact}</p>
        <fieldset className="server-fields" disabled={pending}>
          {operation === 'rename' && <label>新名称<input name="name" defaultValue={summary.name} maxLength={60} required /></label>}
          {operation === 'transfer' && <>
            <p>当前服主 <strong>{summary.ownerName}</strong> <small>#{summary.ownerId}</small></p>
            {member && <p role="status">新服主 <strong>{member.name}</strong> <small>#{member.id}</small></p>}
            <MemberDirectory path={path} invalidate={invalidate} chosen={member} choose={setMember} />
          </>}
          <label>操作原因<textarea name="reason" rows={3} maxLength={500} required /></label>
        </fieldset>
        {submitError && <p className="error" role="alert">{submitError}</p>}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="secondary" disabled={pending} onClick={() => chooseOperation(null)}>取消</button>
        <button type="submit" className="primary" disabled={pending || (operation === 'transfer' && !member)}>
          {pending ? '正在保存…' : active.confirmation}
        </button>
      </footer>
    </form> : <>
      <div className="dialog-body">
        {identity}
        {error ? <RequestError error={error} retry={reload} />
          : !data ? <p role="status">正在加载服务器详情…</p> : <>
            <div className="status-filters server-detail-tabs" role="group" aria-label="详情栏目">
              {(Object.keys(tabs) as DetailTab[]).map(value => <button key={value} type="button"
                aria-pressed={tab === value} onClick={() => setTab(value)}>{tabs[value]}</button>)}
            </div>
            {tab === 'overview' ? <>
              <dl className="server-facts">
                <div><dt>服主</dt><dd>{data.ownerName} <small>#{data.ownerId}</small></dd></div>
                <div><dt>创建时间</dt><dd><ServerDate value={data.createdAt} /></dd></div>
                <div><dt>实时分片</dt><dd>{data.realtimePool}</dd></div>
              </dl>
              <div className="user-operations">
                <button type="button" className="secondary" onClick={() => chooseOperation('rename')}>修改名称</button>
                <button type="button" className="secondary" onClick={() => chooseOperation('transfer')}>移交服主</button>
                <button type="button" className="secondary" onClick={() => chooseOperation(data.disabled ? 'enable' : 'disable')}>
                  {data.disabled ? '恢复服务器' : '停用服务器'}
                </button>
              </div>
            </> : tab === 'members' ? <>
              <h3>成员名单（共 {data.memberCount} 人）</h3>
              <MemberDirectory path={path} invalidate={invalidate} />
            </> : <>
              {tab === 'channels' && <h3>频道目录（共 {data.channelCount} 个）</h3>}
              <ServerRecords key={tab} path={path} kind={tab} invalidate={invalidate} />
            </>}
          </>}
      </div>
      <footer className="dialog-footer"><button type="button" className="secondary" onClick={close}>返回列表</button></footer>
    </>}
  </Modal>
}
