import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookOpen,
  ChevronLeft, ChevronRight, CircleAlert, Flag, Layers3, LayoutDashboard, LogOut, Megaphone, Plus, Radio, RefreshCw, Search, Menu,
  Users, X,
} from 'lucide-react'
import { api, ApiError, errorMessage } from './api'
import type { Account, Audit, ContextMessage, Page, Report, ReportStatus, ServerRow, UserRow } from './api'
import { AnnouncementsPanel } from './Announcements'
import { RealtimeCapacityPanel } from './RealtimeCapacity'
import { AuditFilters } from './AuditFilters'
import type { AuditFilterValues } from './AuditFilters'
import { Modal } from './Modal'
import { UserManagementDialog } from './UserManagement'
import { DashboardPanel } from './Dashboard'
import './style.css'

const tabs = [
  { id: 'dashboard', label: '数据大屏', icon: LayoutDashboard },
  { id: 'reports', label: '举报处理', description: '查看举报内容和频道上下文，记录处理结论。', icon: Flag },
  { id: 'users', label: '用户管理', description: '创建账号、编辑资料、重置密码并管理会话和权限。', icon: Users },
  { id: 'servers', label: '服务器管理', description: '查看社区及服主，停用或恢复服务器。', icon: Layers3 },
  { id: 'announcements', label: '全服通知', description: '向所有跑团服务器的登录用户发布通知。', icon: Megaphone },
  { id: 'audit', label: '审计日志', description: '查看管理员登录、退出和运营操作记录。', icon: BookOpen },
  { id: 'realtime', label: '实时分片', description: '查看每个部署的连接余量、运行节点和分配的服务器数量。', icon: Radio },
] as const

type Tab = (typeof tabs)[number]['id']
type Row = UserRow | ServerRow | Report | Audit
type Selection =
  | { type: 'reports'; item: Report }
  | { type: 'users'; item: UserRow | null }
  | { type: 'servers'; item: ServerRow }

const chatUrl = import.meta.env.VITE_CHAT_URL || (import.meta.env.DEV ? 'http://localhost:5173' : '')
const statusText: Record<ReportStatus, string> = { OPEN: '待处理', RESOLVED: '已处理', DISMISSED: '已驳回' }
const userStatuses = { '': '全部账号', ACTIVE: '未封禁', BANNED: '已封禁', ADMIN: '平台管理员' } as const
const auditActions: Record<string, string> = {
  BAN_USER: '封禁用户', UNBAN_USER: '解封用户',
  CREATE_USER: '创建用户', UPDATE_USER_PROFILE: '编辑账号资料', RESET_USER_PASSWORD: '重置密码',
  GRANT_PLATFORM_ADMIN: '授予平台管理员', REVOKE_PLATFORM_ADMIN: '撤销平台管理员', REVOKE_USER_SESSIONS: '结束所有会话',
  DISABLE_SERVER: '停用服务器', ENABLE_SERVER: '恢复服务器',
  RESOLVED_REPORT: '处理举报', DISMISSED_REPORT: '驳回举报',
  PUBLISH_ANNOUNCEMENT: '发布全服通知', WITHDRAW_ANNOUNCEMENT: '撤回全服通知',
  ADMIN_LOGIN_SUCCEEDED: '管理员登录成功', ADMIN_LOGIN_FAILED: '管理员登录失败', ADMIN_LOGOUT: '管理员退出',
  ADMIN_LOGIN_LIMITED: '登录受限',
}
const auditTargets: Record<string, string> = { USER: '用户', SERVER: '服务器', REPORT: '举报', ANNOUNCEMENT: '全服通知' }
const searchLabels: Partial<Record<Tab, string>> = {
  users: '搜索 ID、昵称、邮箱或 QQ 号',
  servers: '搜索服务器名称或服主',
}

function date(value: string, showSeconds = false) {
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    second: showSeconds ? '2-digit' : undefined,
  })
}

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">录</span><div>TRPG Chat<small>团录 · 运营后台</small></div></div>
}

function App() {
  const [account, setAccount] = useState<Account | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const timeout = AbortSignal.timeout(5_000)
    api<Account>('/auth/me', { signal: AbortSignal.any([controller.signal, timeout]) })
      .then(setAccount)
      .catch((cause) => {
        if (!controller.signal.aborted && !(cause instanceof ApiError && cause.status === 401)) {
          setError(timeout.aborted ? '检查登录状态超时，请刷新页面或重新登录。' : errorMessage(cause))
        }
      })
      .finally(() => { if (!controller.signal.aborted) setReady(true) })
    return () => controller.abort()
  }, [])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      setAccount(await api<Account>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      }))
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  async function logout() {
    setPending(true)
    setError('')
    try {
      await api('/auth/logout', { method: 'POST' })
      setAccount(null)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setAccount(null)
      else setError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  const invalidate = useCallback((message = '登录已失效，请重新登录。') => {
    setError(message)
    setAccount(null)
  }, [])

  function updateAccount(profile: Pick<Account, 'name' | 'email' | 'avatarUrl'>) {
    setAccount(current => current && { ...current, ...profile })
  }

  if (account?.platformAdmin) {
    return <Console account={account} pending={pending} error={error} logout={logout} invalidate={invalidate}
      updateAccount={updateAccount} />
  }

  return <div className="auth">
    <aside className="auth-aside">
      <Brand />
      <div className="auth-emblem" aria-hidden="true"><BookOpen strokeWidth={0.75} /></div>
    </aside>
    <main className="auth-main">
      {chatUrl && <a href={chatUrl} className="back-link"><ArrowLeft size={16} /> 返回聊天</a>}
      {!ready ? <p role="status">正在检查登录状态…</p> : account ? (
        <section className="auth-form">
          <h1>需要管理员权限</h1>
          <p>当前账号 {account.email ?? account.name} 没有平台管理权限。</p>
          <button className="primary" disabled={pending} onClick={logout}>切换账号 <ArrowRight size={17} /></button>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      ) : (
        <form className="auth-form" onSubmit={login}>
          <h1>登录运营后台</h1>
          <label>邮箱<input type="email" name="email" autoComplete="username" placeholder="admin@example.com" required /></label>
          <label>密码<input type="password" name="password" autoComplete="current-password" required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" type="submit" disabled={pending}>{pending ? '正在登录…' : '进入后台'} <ArrowRight size={17} /></button>
        </form>
      )}
    </main>
  </div>
}

function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'positive' | 'restricted' | 'pending'; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

function Console({ account, pending, error, logout, invalidate, updateAccount }: {
  account: Account
  pending: boolean
  error: string
  logout: () => void
  invalidate: (message?: string) => void
  updateAccount: (profile: Pick<Account, 'name' | 'email' | 'avatarUrl'>) => void
}) {
  const [tab, setTab] = useState<Tab>('dashboard')
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState('')
  const [filter, setFilter] = useState<ReportStatus | ''>('OPEN')
  const [userStatus, setUserStatus] = useState<keyof typeof userStatuses>('')
  const [navOpen, setNavOpen] = useState(false)
  const navToggle = useRef<HTMLButtonElement>(null)
  const sectionHeading = useRef<HTMLHeadingElement>(null)
  const [auditFilters, setAuditFilters] = useState<AuditFilterValues>({})
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const [list, setList] = useState<Page<Row> | null>(null)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState<Selection | null>(null)
  const [notice, setNotice] = useState('')
  const current = tabs.find((entry) => entry.id === tab)!
  const searchLabel = searchLabels[tab]
  const headers: Record<Exclude<Tab, 'dashboard' | 'announcements' | 'realtime'>, string[]> = {
    reports: ['举报内容', '来源', '状态', '提交时间', '操作'],
    users: ['账号', '角色', '状态', '注册时间', '操作'],
    servers: ['服务器', '服主', '状态', '创建时间', '操作'],
    audit: ['关联账号', '操作', '对象', '原因', '时间'],
  }

  useEffect(() => {
    if (tab === 'dashboard' || tab === 'announcements' || tab === 'realtime') return
    const controller = new AbortController()
    const params = new URLSearchParams({ page: String(page) })
    if (query && searchLabel) params.set('q', query)
    if (filter && tab === 'reports') params.set('status', filter)
    if (userStatus && tab === 'users') params.set('status', userStatus)
    if (tab === 'audit') {
      for (const [key, value] of Object.entries(auditFilters)) {
        if (value) params.set(key, value)
      }
    }
    setList(null)
    setLoadError('')
    api<Page<Row>>(`/admin/${tab}?${params}`, { signal: controller.signal })
      .then((next) => {
        if (controller.signal.aborted) return
        if (tab === 'users' && page > 0 && next.items.length === 0) setPage(page - 1)
        else setList(next)
      })
      .catch((cause) => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) invalidate()
        else setLoadError(errorMessage(cause))
      })
    return () => controller.abort()
  }, [tab, page, query, searchLabel, filter, userStatus, auditFilters, revision, invalidate])

  function switchTab(next: Tab) {
    if (navOpen) {
      setNavOpen(false)
      navToggle.current?.focus()
    }
    if (next === tab) return
    setList(null)
    setLoadError('')
    setTab(next)
    setPage(0)
    setDraft('')
    setQuery('')
    if (tab === 'users') setUserStatus('')
    if (tab === 'audit') setAuditFilters({})
    setNotice('')
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = draft.trim()
    if (page === 0 && next === query) return
    setList(null)
    setPage(0)
    setQuery(next)
  }

  function turnPage(next: number) {
    setList(null)
    setPage(next)
  }

  function finish(message: string) {
    setSelected(null)
    setNotice(message)
    setList(null)
    setRevision(value => value + 1)
    requestAnimationFrame(() => sectionHeading.current?.focus())
  }

  return <div className="console-shell">
    <aside className="sidebar" onKeyDown={event => {
      if (navOpen && event.key === 'Escape') {
        setNavOpen(false)
        navToggle.current?.focus()
      }
    }}>
      <div className="sidebar-header">
        <Brand />
        <button className="secondary nav-toggle" aria-expanded={navOpen} aria-controls="console-menu" ref={navToggle} onClick={() => setNavOpen(!navOpen)}>
          {navOpen ? <X size={17} /> : <Menu size={17} />} 菜单
        </button>
      </div>
      <div className={navOpen ? 'sidebar-body open' : 'sidebar-body'} id="console-menu">
        <nav aria-label="运营模块">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} aria-current={id === tab ? 'page' : undefined} onClick={() => switchTab(id)}>
              <Icon size={18} /> {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-actions">
          <div className="operator"><span className="avatar" aria-hidden="true">{Array.from(account.name)[0] || '管'}</span><div><strong>{account.name}</strong><small>平台管理员</small></div></div>
          {chatUrl && <a href={chatUrl}><ArrowUpRight size={17} /> 返回聊天</a>}
          <button disabled={pending} onClick={logout}><LogOut size={17} /> 退出登录</button>
        </div>
      </div>
    </aside>
    <main className="workspace">
      <section className={tab === 'dashboard' ? 'workspace-content dashboard-workspace' : 'workspace-content'} aria-labelledby="section-title">
        {'description' in current && <header className="intro">
          <h1 id="section-title" ref={sectionHeading} tabIndex={-1}>{current.label}</h1>
          <p>{current.description}</p>
        </header>}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {tab === 'dashboard' ? <DashboardPanel title={current.label} headingRef={sectionHeading} invalidate={invalidate} />
          : tab === 'announcements' ? <AnnouncementsPanel invalidate={invalidate} />
          : tab === 'realtime' ? <RealtimeCapacityPanel invalidate={invalidate} /> : <div className="panel">
          <div className={tab === 'users' ? 'toolbar user-toolbar' : 'toolbar'}>
            {tab === 'reports' ? <div className="status-filters" role="group" aria-label="举报状态">
              {(['OPEN', 'RESOLVED', 'DISMISSED', ''] as const).map(value => <button key={value} type="button"
                aria-pressed={filter === value} onClick={() => { setFilter(value); setPage(0) }}>
                {value ? statusText[value] : '全部'}
              </button>)}
            </div> : searchLabel ? <form className="search" onSubmit={search}>
              <Search size={17} aria-hidden="true" />
              <input type="search" aria-label={searchLabel} placeholder={searchLabel} maxLength={tab === 'users' ? 254 : 100}
                value={draft} onChange={event => setDraft(event.target.value)} />
              <button className="secondary" type="submit">搜索</button>
            </form> : <h2>筛选条件</h2>}
            <div className="toolbar-actions">
              {tab === 'users' && <select className="user-status" aria-label="筛选账号状态" value={userStatus} onChange={event => {
                turnPage(0)
                setUserStatus(event.target.value as keyof typeof userStatuses)
              }}>
                {Object.entries(userStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>}
              <button className="icon-button refresh" aria-label="刷新列表" title="刷新列表" onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} /></button>
              {tab === 'users' && <button className="primary" type="button" onClick={() => setSelected({ type: 'users', item: null })}><Plus size={17} /> 创建用户</button>}
            </div>
          </div>
          {tab === 'audit' && <AuditFilters actions={auditActions} apply={values => {
            setPage(0)
            setAuditFilters(values)
          }} />}
          {loadError ? <div className="empty">
            <CircleAlert size={24} /><p>{loadError}</p><button className="secondary" onClick={() => setRevision(revision + 1)}>重试</button>
          </div> : <div className="table-scroll">
            <table className={tab === 'audit' ? 'ledger audit-table' : 'ledger action-table'} aria-label={current.label} role="table">
              <thead><tr>{headers[tab].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>
                {!list?.items.length && <tr><td colSpan={5} className="empty-cell"><div className="empty" role="status">
                  <current.icon size={26} /><p>{list ? '暂无符合条件的记录' : '正在加载…'}</p>
                </div></td></tr>}
                {list?.items.map((item) => <tr key={item.id}>
                  {'messageId' in item ? <>
                    <td><strong className="clip" title={item.body}>{item.body || '（消息已删除）'}</strong><small className="clip" title={item.reason}>{item.reason}</small></td>
                    <td data-label="来源">{item.serverName}<small>#{item.channelName}</small></td>
                    <td><Badge tone={item.status === 'OPEN' ? 'pending' : item.status === 'RESOLVED' ? 'positive' : 'neutral'}>{statusText[item.status]}</Badge></td>
                    <td data-label="提交时间"><time dateTime={item.createdAt}>{date(item.createdAt)}</time></td>
                    <td><button className="text-button" onClick={() => setSelected({ type: 'reports', item })}>{item.status === 'OPEN' ? '审核' : '查看'} <ChevronRight size={16} /></button></td>
                  </> : 'email' in item ? <>
                    <td>
                      <strong>{item.name}</strong>
                      {item.email ? <small>{item.email}</small> : item.qqNumber && <small>QQ {item.qqNumber}</small>}
                      <small>#{item.id}</small>
                    </td>
                    <td data-label="角色">{item.platformAdmin ? '平台管理员' : '普通用户'}</td>
                    <td><Badge tone={item.banned ? 'restricted' : 'positive'}>{item.banned ? '已封禁' : '正常'}</Badge></td>
                    <td data-label="注册时间"><time dateTime={item.createdAt}>{date(item.createdAt)}</time></td>
                    <td><button className="text-button" aria-label={`管理账号 ${item.name} #${item.id}`} onClick={() => setSelected({ type: 'users', item })}>管理 <ChevronRight size={16} /></button></td>
                  </> : 'ownerName' in item ? <>
                    <td><strong>{item.name}</strong></td>
                    <td data-label="服主">{item.ownerName}</td>
                    <td><Badge tone={item.disabled ? 'restricted' : 'positive'}>{item.disabled ? '已停用' : '运行中'}</Badge></td>
                    <td data-label="创建时间"><time dateTime={item.createdAt}>{date(item.createdAt)}</time></td>
                    <td><button className="text-button" onClick={() => setSelected({ type: 'servers', item })}>{item.disabled ? '恢复' : '停用'} <ChevronRight size={16} /></button></td>
                  </> : <>
                    <td>
                      <strong>{item.actorName}</strong>
                      {item.actorEmail && <small className="clip" title={item.actorEmail}>{item.actorEmail}</small>}
                      {item.actorId != null && <small>#{item.actorId}</small>}
                    </td>
                    <td data-label="操作">{auditActions[item.action] || item.action}</td>
                    <td data-label="对象">
                      {item.targetName && <strong className="clip" title={item.targetName}>{item.targetName}</strong>}
                      <small>{auditTargets[item.targetType] || item.targetType} #{item.targetId}</small>
                    </td>
                    <td data-label="原因" className="audit-reason">{item.reason || '—'}</td>
                    <td data-label="时间"><time dateTime={item.createdAt}>{date(item.createdAt, true)}</time></td>
                  </>}
                </tr>)}
              </tbody>
            </table>
          </div>}
          <footer className="pagination">
            <span>第 {page + 1} 页{list && ` · 本页 ${list.items.length} 条`}</span>
            <button className="icon-button" aria-label="上一页" disabled={!page || !list} onClick={() => turnPage(page - 1)}><ChevronLeft size={18} /></button>
            <button className="icon-button" aria-label="下一页" disabled={!list?.hasMore} onClick={() => turnPage(page + 1)}><ChevronRight size={18} /></button>
          </footer>
        </div>}
      </section>
    </main>
    {selected?.type === 'users' ? <UserManagementDialog target={selected.item} operator={account.id}
      close={() => setSelected(null)} invalidate={invalidate} saved={(message, id, profile) => {
        if (profile) updateAccount(profile)
        if (id !== undefined && !query && !userStatus) setPage(0)
        finish(id === undefined ? message : `用户 #${id} 已创建。`)
      }} /> : selected && <ActionDialog selection={selected}
      close={() => setSelected(null)} invalidate={invalidate} saved={() => finish('处理结果已保存。')} />}
  </div>
}

function ActionDialog({ selection, close, saved, invalidate }: {
  selection: Exclude<Selection, { type: 'users' }>
  close: () => void
  saved: () => void
  invalidate: () => void
}) {
  const [reason, setReason] = useState('')
  const [decision, setDecision] = useState<'RESOLVED' | 'DISMISSED'>('RESOLVED')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [context, setContext] = useState<ContextMessage[] | null>(null)
  const [contextError, setContextError] = useState('')
  const report = selection.type === 'reports' ? selection.item : null
  const reportId = report?.id
  const canEdit = !report || report.status === 'OPEN'
  const title = selection.type === 'reports' ? '举报详情'
    : (selection.item.disabled ? '恢复服务器' : '停用服务器')

  const confirmLabel = report ? (decision === 'RESOLVED' ? '标记为已处理' : '驳回举报') : title
  const impact = selection.type === 'servers' && !selection.item.disabled ? '停用后，成员将无法访问此服务器。' : ''

  useEffect(() => {
    if (reportId === undefined) return
    const controller = new AbortController()
    api<ContextMessage[]>(`/admin/reports/${reportId}/context`, { signal: controller.signal })
      .then(next => { if (!controller.signal.aborted) setContext(next) })
      .catch(cause => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) invalidate()
        else setContextError(errorMessage(cause))
      })
    return () => controller.abort()
  }, [reportId, invalidate])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canEdit || pending || !reason.trim()) return
    const detail = selection.type === 'reports' ? { status: decision }
      : { disabled: !selection.item.disabled }
    setPending(true)
    setError('')
    try {
      await api(`/admin/${selection.type}/${selection.item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...detail, reason: reason.trim() }),
      })
      saved()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) invalidate()
      else setError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  return <Modal title={title} close={close} pending={pending}>
    <form className="dialog-form" onSubmit={submit}>
      <div className="dialog-body">
        {report ? <>
          <div className="report-meta">
            <Badge tone={report.status === 'OPEN' ? 'pending' : 'neutral'}>{statusText[report.status]}</Badge>
            <span>{report.serverName} / #{report.channelName}</span>
          </div>
          <dl className="report-details">
            <dt>提交时间</dt><dd><time dateTime={report.createdAt}>{date(report.createdAt)}</time></dd>
            <dt>举报人</dt><dd>{report.reporterName}</dd>
            <dt>被举报人</dt><dd>{report.authorName}</dd>
            <dt>举报理由</dt><dd>{report.reason}</dd>
            <dt>被举报消息</dt><dd>{report.body || '（消息已删除）'}</dd>
            {report.resolution && <><dt>处理原因</dt><dd>{report.resolution}</dd></>}
          </dl>
          <details className="context" open>
            <summary>频道上下文</summary>
            {contextError ? <p className="error" role="alert">{contextError}</p> : !context
              ? <p role="status">正在加载上下文…</p> : !context.length
                ? <p>暂无上下文消息</p> : context.map((message) => <article key={message.id} className={String(message.id) === String(report.messageId) ? 'reported-message' : undefined}>
                  <div><strong>{message.authorName}</strong> {String(message.id) === String(report.messageId) && <span className="message-marker">被举报消息</span>} <time dateTime={message.createdAt}>{date(message.createdAt)}</time></div>
                  <p>{message.deleted ? '（消息已删除）' : message.body}</p>
                </article>)}
          </details>
        </> : selection.type !== 'reports' && <div className="target">
          <span>目标服务器 #{selection.item.id}</span><strong>{selection.item.name}</strong>
          <small>服主 · {selection.item.ownerName}</small>
          {impact && <p className="impact"><CircleAlert size={15} />{impact}</p>}
        </div>}
        {canEdit && <>
          {report && <label>结论<select value={decision} onChange={(event) => setDecision(event.target.value as typeof decision)}>
            <option value="RESOLVED">标记为已处理</option><option value="DISMISSED">驳回举报</option>
          </select></label>}
          <label>处理原因<textarea rows={3} maxLength={500} required value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="secondary" disabled={pending} onClick={close}>{canEdit ? '取消' : '关闭'}</button>
        {canEdit && <button className="primary" type="submit" disabled={!reason.trim() || pending}>{pending ? '正在保存…' : confirmLabel}</button>}
      </footer>
    </form>
  </Modal>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
