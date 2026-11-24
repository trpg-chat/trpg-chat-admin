import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, ApiError, errorMessage } from './api'

interface Capacity {
  id: string
  assignedServers: number
  telemetryAvailable: boolean
  replicas: { node: string; connections: number; target: number }[]
}

function poolName(id: string) {
  if (id === 'default') return '默认分片'
  if (id === 'secondary') return '分片 2'
  return id
}

export function RealtimeCapacityPanel({ invalidate }: { invalidate: () => void }) {
  const [rows, setRows] = useState<Capacity[]>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setRevision(value => value + 1), 15000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    api<Capacity[]>('/admin/realtime-capacity', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return
      setRows(data)
      setError('')
    }).catch(cause => {
      if (controller.signal.aborted) return
      if (cause instanceof ApiError && cause.status === 401) invalidate()
      else setError(errorMessage(cause))
    })
    return () => controller.abort()
  }, [revision, invalidate])

  return <div className="panel">
    <div className="toolbar">
      <div><h2>连接容量</h2><p>每 15 秒刷新。估算余量为各副本剩余连接数之和。</p></div>
      <button className="icon-button" aria-label="刷新分片" title="刷新分片" onClick={() => setRevision(value => value + 1)}>
        <RefreshCw size={16} />
      </button>
    </div>
    {error ? <p className="empty" role="alert">{error}</p> : !rows ? <p className="empty" role="status">正在加载…</p>
      : <div className="table-scroll">
        <table className="ledger capacity-table" aria-label="各分片连接容量" role="table">
          <thead><tr>{['分片', '运行节点', '报告副本', '跑团服务器', 'SSE 连接 / 目标', '估算余量'].map(label =>
            <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{!rows.length && <tr><td className="empty-cell" colSpan={6}><p className="empty" role="status">暂无分片</p></td></tr>}{rows.map(row => {
            const nodes = [...new Set(row.replicas.map(replica => replica.node))].sort().join('、')
            const connections = row.replicas.reduce((sum, replica) => sum + replica.connections, 0)
            const targets = row.replicas.reduce((sum, replica) => sum + replica.target, 0)
            const headroom = row.replicas.reduce((sum, replica) => sum + Math.max(0, replica.target - replica.connections), 0)
            const hasSample = row.replicas.length > 0
            return <tr key={row.id}>
              <th scope="row">{poolName(row.id)}</th>
              <td data-label="运行节点">{nodes || '—'}</td>
              <td data-label="报告副本">{row.telemetryAvailable ? row.replicas.length : '—'}</td>
              <td data-label="跑团服务器">{row.assignedServers}</td>
              <td data-label="SSE 连接 / 目标">{hasSample ? `${connections} / ${targets}` : '—'}</td>
              <td data-label="估算余量">{hasSample ? `${headroom} 条连接` : row.telemetryAvailable ? '等待采样' : '遥测不可用'}</td>
            </tr>
          })}</tbody>
        </table>
      </div>}
  </div>
}
