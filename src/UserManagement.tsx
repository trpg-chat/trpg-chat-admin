import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CircleAlert } from 'lucide-react'
import { api, ApiError, errorMessage } from './api'
import type { Account, Id, LoginRecord, Page, UserDetails, UserRow } from './api'
import { Pagination, RequestError, useAdminRequest } from './AdminList'
import { Modal } from './Modal'

type Operation = 'profile' | 'password' | 'role' | 'ban' | 'revoke' | 'create'
type Request = { suffix: string; method: string; body: object; success: string }

const titles = {
  profile: '编辑账号资料',
  password: '重置密码',
  role: '更改平台角色',
  ban: '更改封禁状态',
  revoke: '结束所有会话',
  create: '创建用户',
}

const impacts: Partial<Record<Operation, string>> = {
  profile: '更改登录标识会结束所有会话，并使之前发出的密码重置链接失效。填写邮箱后使用邮箱登录。',
  password: '新密码立即生效。所有会话和此前发出的密码重置链接都会失效。',
  role: '角色变更立即生效。用户需要重新登录，旧的密码重置链接将失效。',
  revoke: '所有设备都需要重新登录。此前发出的密码重置链接也会失效。',
}

function operationRequest(operation: Operation, form: FormData, user: UserDetails | null): Request {
  const value = (field: string) => String(form.get(field) ?? '')
  const reason = value('reason').trim()
  if (!reason) throw new Error('请填写操作原因。')
  let password = ''
  if (operation === 'password' || operation === 'create') {
    password = value('password')
    if (password.length < 10 || new TextEncoder().encode(password).length > 72) {
      throw new Error('密码至少 10 个字符，最多 72 字节。')
    }
    if (password !== value('passwordConfirmation')) throw new Error('两次输入的密码不一致。')
  }
  if (operation === 'profile' || operation === 'create') {
    const name = value('name').trim()
    const email = user?.bootstrapAdmin ? user.email : value('email').trim() || null
    const qqNumber = value('qqNumber').trim() || null
    const avatarUrl = value('avatarUrl').trim() || null
    if (!name) throw new Error('请填写昵称。')
    if (!email && !qqNumber) throw new Error('请填写登录邮箱或 QQ 号。')
    const profile = { name, email, qqNumber, avatarUrl, reason }
    return operation === 'create'
      ? { suffix: '', method: 'POST', body: { ...profile, password }, success: '用户已创建。' }
      : { suffix: '/profile', method: 'PATCH', body: profile, success: '账号资料已保存。' }
  }
  if (operation === 'password') {
    return { suffix: '/password', method: 'PUT', body: { password, reason }, success: '密码已重置。' }
  }
  if (operation === 'role') {
    return {
      suffix: '/role', method: 'PATCH', body: { platformAdmin: !user?.platformAdmin, reason },
      success: user?.platformAdmin ? '平台管理员权限已撤销。' : '平台管理员权限已授予。',
    }
  }
  if (operation === 'ban') {
    return {
      suffix: '', method: 'PATCH', body: { banned: !user?.banned, reason },
      success: user?.banned ? '用户已解封。' : '用户已封禁。',
    }
  }
  return { suffix: '/revoke-sessions', method: 'POST', body: { reason }, success: '所有会话已结束。' }
}

function AccountFields({ user, pending }: { user: UserDetails | null; pending: boolean }) {
  return <>
    <label>昵称<input name="name" defaultValue={user?.name} maxLength={40} disabled={pending} required /></label>
    <label>邮箱<input name="email" type="email" defaultValue={user?.email ?? ''} maxLength={254}
      autoComplete="off" readOnly={user?.bootstrapAdmin} disabled={pending} required={user?.platformAdmin} /></label>
    <label>QQ 号<input name="qqNumber" inputMode="numeric" pattern="[1-9][0-9]{4,10}" maxLength={11}
      title="5–11 位数字，首位不可为 0" defaultValue={user?.qqNumber ?? ''} disabled={pending} /></label>
    <label>头像链接<input name="avatarUrl" type="url" defaultValue={user?.avatarUrl ?? ''} maxLength={1000}
      placeholder="https://" disabled={pending} /></label>
  </>
}

function PasswordFields({ pending }: { pending: boolean }) {
  return <>
    <label>新密码<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72}
      aria-describedby="password-format" disabled={pending} required /></label>
    <small id="password-format" className="user-help">至少 10 个字符，最多 72 字节。</small>
    <label>确认密码<input name="passwordConfirmation" type="password" autoComplete="new-password" minLength={10} maxLength={72}
      disabled={pending} required /></label>
  </>
}

const loginTimeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'medium', hour12: false,
})

function LoginHistory({ path, invalidate }: { path: string; invalidate: () => void }) {
  const [page, setPage] = useState(0)
  const { data, error, reload } = useAdminRequest<Page<LoginRecord>>(`${path}/login-history?page=${page}`, invalidate)
  const timeLabel = '登录时间（北京时间）'
  return <>
    {error ? <RequestError error={error} retry={reload} />
      : !data ? <p role="status">正在加载登录记录…</p>
      : !data.items.length ? <p role="status">暂无登录记录。</p>
      : <table className="ledger" aria-label="登录记录">
        <thead><tr><th scope="col">{timeLabel}</th><th scope="col">来源 IP</th></tr></thead>
        <tbody>{data.items.map(record => <tr key={record.id}>
          <td data-label={timeLabel}><time dateTime={record.loggedInAt}>{loginTimeFormat.format(new Date(record.loggedInAt))}</time></td>
          <td data-label="来源 IP"><code>{record.sourceIp}</code></td>
        </tr>)}</tbody>
      </table>}
    {(page > 0 || data?.hasMore) && <Pagination page={page} loaded={Boolean(data || error)} hasMore={data?.hasMore} change={setPage} />}
  </>
}

export function UserManagementDialog({ target, operator, close, saved, invalidate }: {
  target: UserRow | null
  operator: Id
  close: () => void
  saved: (message: string, id?: Id, selfProfile?: Pick<Account, 'name' | 'email' | 'avatarUrl'>) => void
  invalidate: (message?: string) => void
}) {
  const [user, setUser] = useState<UserDetails | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [operation, setOperation] = useState<Operation | null>(target ? null : 'create')
  const [pending, setPending] = useState(false)
  const [revision, setRevision] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const targetId = target?.id
  const path = targetId === undefined ? '/admin/users' : `/admin/users/${targetId}`
  const self = user !== null && String(user.id) === String(operator)

  useEffect(() => {
    if (targetId === undefined) return
    const controller = new AbortController()
    api<UserDetails>(path, { signal: controller.signal })
      .then(details => { if (!controller.signal.aborted) setUser(details) })
      .catch(cause => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) invalidate()
        else setLoadError(errorMessage(cause))
      })
    return () => controller.abort()
  }, [targetId, path, revision, invalidate])

  function choose(next: Operation | null) {
    setSubmitError('')
    setOperation(next)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!operation || pending) return
    const form = new FormData(event.currentTarget)
    setSubmitError('')
    try {
      const request = operationRequest(operation, form, user)
      setPending(true)
      const created = await api<UserDetails | undefined>(path + request.suffix, {
        method: request.method, body: JSON.stringify(request.body),
      })
      if (self && (operation === 'password' || operation === 'revoke')) {
        invalidate(request.success + '请重新登录。')
      } else if (self && operation === 'profile') {
        const email = user.bootstrapAdmin ? user.email : String(form.get('email')).trim().toLowerCase() || null
        if (email !== user.email) {
          invalidate('登录邮箱已更新，请使用新邮箱登录。')
          return
        }
        saved(request.success, undefined, {
          name: String(form.get('name')).trim(),
          email,
          avatarUrl: String(form.get('avatarUrl')).trim() || undefined,
        })
      } else {
        saved(request.success, created?.id)
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) invalidate()
      else setSubmitError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  const roleAction = user?.platformAdmin ? '撤销平台管理员' : '授予平台管理员'
  const banAction = user?.banned ? '解封用户' : '封禁用户'
  const title = operation === 'role' ? roleAction : operation === 'ban' ? banAction
    : operation ? titles[operation] : '账号详情'
  const impact = operation === 'ban' && !user?.banned
    ? '封禁会结束所有会话、使旧的密码重置链接失效，并阻止后续登录。'
    : operation ? impacts[operation] : undefined
  const confirmLabel = operation === 'profile' ? '保存资料' : title
  const account = user ?? target
  const canManageCredentials = user && (!user.bootstrapAdmin || self)
  const canChangeRole = user && !user.bootstrapAdmin
    && (user.platformAdmin ? !self : Boolean(user.email) && !user.banned)

  return <Modal title={title} close={close} pending={pending}>
    {operation ? <form className="dialog-form" onSubmit={submit}>
      <div className="dialog-body">
        {account && <div className="target">
          <span>账号 #{account.id}{self ? ' · 当前账号' : ''}</span>
          <strong>{account.name}</strong>
          <span>{account.platformAdmin ? '平台管理员' : '普通用户'} · {account.banned ? '已封禁' : '正常'}</span>
        </div>}
        {impact && <p className="impact user-impact"><CircleAlert size={15} />{impact}</p>}
        {self && (operation === 'password' || operation === 'revoke')
          && <p className="impact user-impact"><CircleAlert size={15} />提交后，当前后台会话也会退出。</p>}
        {operation === 'create' && <p className="user-help">填写邮箱或 QQ 号以开通登录。两者都填写时使用邮箱登录。</p>}
        {(operation === 'profile' || operation === 'create') && <AccountFields user={user} pending={pending} />}
        {(operation === 'password' || operation === 'create') && <PasswordFields pending={pending} />}
        <label>操作原因<textarea name="reason" rows={3} maxLength={500} disabled={pending} required /></label>
        {submitError && <p className="error" role="alert">{submitError}</p>}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="secondary" disabled={pending} onClick={operation === 'create' ? close : () => choose(null)}>
          {operation === 'create' ? '取消' : '返回账号详情'}
        </button>
        <button type="submit" className="primary" disabled={pending}>{pending ? '正在保存…' : confirmLabel}</button>
      </footer>
    </form> : <>
      <div className="dialog-body">
        {account && <div className="target">
          <span>账号 #{account.id}{self ? ' · 当前账号' : ''}</span>
          <strong>{account.name}</strong>
          <span>{account.platformAdmin ? '平台管理员' : '普通用户'} · {account.banned ? '已封禁' : '正常'}</span>
        </div>}
        {loadError ? <p className="error" role="alert">{loadError}</p>
          : !user ? <p role="status">正在加载账号详情…</p> : <>
            <div className="status-filters server-detail-tabs" role="group" aria-label="账号详情栏目">
              <button type="button" aria-pressed={!showHistory} onClick={() => setShowHistory(false)}>账号资料</button>
              <button type="button" aria-pressed={showHistory} onClick={() => setShowHistory(true)}>登录记录</button>
            </div>
            {showHistory ? <LoginHistory path={path} invalidate={invalidate} /> : <>
              <dl className="report-details">
                <dt>邮箱</dt><dd>{user.email || '未设置'}</dd>
                <dt>QQ 号</dt><dd>{user.qqNumber || '未设置'}</dd>
                <dt>登录方式</dt><dd>{user.email ? '邮箱' : 'QQ 号'}</dd>
                <dt>头像链接</dt><dd>{user.avatarUrl || '未设置'}</dd>
                <dt>注册时间</dt>
                <dd><time dateTime={user.createdAt}>{new Date(user.createdAt).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })}</time></dd>
                <dt>有效会话</dt><dd>{user.activeSessions}</dd>
              </dl>
              <div className="user-operations" role="group" aria-label="账号操作">
                <button type="button" className="secondary" onClick={() => choose('profile')}>{titles.profile}</button>
                {canManageCredentials && <button type="button" className="secondary" onClick={() => choose('password')}>{titles.password}</button>}
                {canManageCredentials && <button type="button" className="secondary" onClick={() => choose('revoke')}>{titles.revoke}</button>}
                {canChangeRole && <button type="button" className="secondary" onClick={() => choose('role')}>{roleAction}</button>}
                {!user.platformAdmin && <button type="button" className="secondary" onClick={() => choose('ban')}>{banAction}</button>}
              </div>
              {user.bootstrapAdmin ? <p className="user-help">初始管理员的邮箱和平台角色受保护。密码和会话由该管理员本人管理。</p>
                : user.platformAdmin ? <p className="user-help">{self ? '撤销当前账号的管理员权限需要由其他管理员操作。' : '封禁平台管理员前须先撤销其平台权限。'}</p>
                  : !user.email || user.banned ? <p className="user-help">授予平台管理员权限前，账号须已设置邮箱且处于正常状态。</p> : null}
            </>}
          </>}
      </div>
      <footer className="dialog-footer">
        {loadError && <button type="button" className="secondary" onClick={() => {
          setLoadError('')
          setRevision(value => value + 1)
        }}>重试</button>}
        <button type="button" className="secondary" onClick={close}>关闭</button>
      </footer>
    </>}
  </Modal>
}
