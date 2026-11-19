import { useState } from 'react'
import type { FormEvent } from 'react'

export type AuditFilterValues = { account?: string; from?: string; before?: string }

export function AuditFilters({ apply }: { apply: (values: AuditFilterValues) => void }) {
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const account = String(form.get('account')).trim()
    const start = String(form.get('start'))
    const end = String(form.get('end'))
    const from = start ? Date.parse(start) : null
    // Include the entire selected end minute.
    const before = end ? Date.parse(end) + 60_000 : null
    if (Number.isNaN(from) || Number.isNaN(before)) {
      setError('请输入有效的筛选时间。')
      return
    }
    if (from != null && before != null && from >= before) {
      setError('开始时间不能晚于结束时间。')
      return
    }
    setError('')
    apply({
      account: account || undefined,
      from: from == null ? undefined : new Date(from).toISOString(),
      before: before == null ? undefined : new Date(before).toISOString(),
    })
  }

  return <form className="audit-filters" onSubmit={submit} onReset={() => {
    setError('')
    apply({})
  }}>
    <label>账号<input name="account" type="search" maxLength={254} placeholder="邮箱或账号 ID" /></label>
    <label>开始时间<input name="start" type="datetime-local" /></label>
    <label>结束时间<input name="end" type="datetime-local" /></label>
    <div className="toolbar-actions">
      <button className="primary" type="submit">应用筛选</button>
      <button className="secondary" type="reset">清除账号和时间</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </form>
}
