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
      <p>估算余量按各副本的连接目标减去当前连接数计算。</p>
      <button className="icon-button" aria-label="刷新分片" title="刷新分片" onClick={() => setRevision(value => value + 1)}>
        <RefreshCw size={16} />
      </button>
    </div>
    {error ? <p className="empty" role="alert">{error}</p> : !rows ? <p className="empty" role="status">正在加载…</p>
      : <div className="table-scroll">
        <table>
          <thead><tr>{['分片', '运行节点', '报告副本', '跑团服务器', 'SSE 连接 / 目标', '估算余量'].map(label =>
            <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map(row => {
            const nodes = [...new Set(row.replicas.map(replica => replica.node))].sort().join('、')
            const connections = row.replicas.reduce((sum, replica) => sum + replica.connections, 0)
            const targets = row.replicas.reduce((sum, replica) => sum + replica.target, 0)
            const headroom = row.replicas.reduce((sum, replica) => sum + Math.max(0, replica.target - replica.connections), 0)
            const hasSample = row.replicas.length > 0
            return <tr key={row.id}>
              <th scope="row">{poolName(row.id)}</th>
              <td>{nodes || '—'}</td>
              <td>{row.telemetryAvailable ? row.replicas.length : '—'}</td>
              <td>{row.assignedServers}</td>
              <td>{hasSample ? `${connections} / ${targets}` : '—'}</td>
              <td>{hasSample ? `${headroom} 条连接` : row.telemetryAvailable ? '等待采样' : '遥测不可用'}</td>
            </tr>
          })}</tbody>
        </table>
      </div>}
  </div>
}
