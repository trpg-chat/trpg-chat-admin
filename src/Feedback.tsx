import { useState } from 'react'
import { Download } from 'lucide-react'
import { ApiError, errorMessage, exportFeedback } from './api'

export function FeedbackPanel({ invalidate }: { invalidate: () => void }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function download() {
    setPending(true)
    setError('')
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
      else setError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  return <div className="panel">
    <div className="toolbar">
      <button className="primary" type="button" disabled={pending} onClick={download}>
        <Download size={17} aria-hidden="true" /> {pending ? '正在导出…' : '导出 CSV'}
      </button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}
