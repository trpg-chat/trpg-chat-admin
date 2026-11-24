import { useState, type FormEvent } from 'react'

export type AuditFilterValues = { q?: string; action?: string; account?: string; from?: string; before?: string }

export function AuditFilters({ actions, apply }: { actions: Record<string, string>; apply: (values: AuditFilterValues) => void }) {
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const read = (key: string) => String(form.get(key) ?? '').trim()
    const start = read('start')
    const end = read('end')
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
      q: read('q'), action: read('action'), account: read('account'),
      from: from == null ? undefined : new Date(from).toISOString(),
      before: before == null ? undefined : new Date(before).toISOString(),
    })
  }

  return <form className="audit-filters" onSubmit={submit} onReset={() => {
    setError('')
    apply({})
  }}>
    <label>关键词<input name="q" type="search" maxLength={100} placeholder="执行人、对象名称或原因" /></label>
    <label>操作类型<select name="action" defaultValue="">
      <option value="">全部操作</option>
      {Object.entries(actions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <label>关联账号<input name="account" type="search" maxLength={254} placeholder="邮箱或账号 ID" /></label>
    <label>开始时间<input name="start" type="datetime-local" /></label>
    <label>结束时间<input name="end" type="datetime-local" /></label>
    <div className="toolbar-actions">
      <button className="primary" type="submit">应用筛选</button>
      <button className="secondary" type="reset">重置</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </form>
}
