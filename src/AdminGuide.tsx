import { useEffect, useState } from 'react'
import { api, ApiError, errorMessage } from './api'
import './admin-guide.css'

type GuideChapter = {
  id: string
  title: string
  steps?: string[]
  paragraphs?: string[]
}

export function AdminGuide({ invalidate }: { invalidate: (message?: string) => void }) {
  const [chapters, setChapters] = useState<GuideChapter[]>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    api<GuideChapter[]>('/admin/guide', { signal: controller.signal })
      .then(next => {
        if (!controller.signal.aborted) setChapters(next)
      })
      .catch(cause => {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) invalidate()
        else setError(errorMessage(cause))
      })

    function revalidate(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload()
    }

    window.addEventListener('pageshow', revalidate)
    return () => {
      controller.abort()
      window.removeEventListener('pageshow', revalidate)
    }
  }, [invalidate, revision])

  useEffect(() => {
    if (!chapters) return
    function focusChapter() {
      const section = document.getElementById(window.location.hash.slice(1))
      if (section?.matches('.admin-guide-chapters > section')) section.focus()
    }
    focusChapter()
    window.addEventListener('hashchange', focusChapter)
    return () => window.removeEventListener('hashchange', focusChapter)
  }, [chapters])

  return <section className="workspace-content" aria-labelledby="section-title">
    <header className="intro">
      <h1 id="section-title">运营说明</h1>
      <p>查阅服务器与账号管理、举报处理、通知发布和审计记录的操作步骤。</p>
    </header>
    {error ? <div className="panel admin-guide-feedback">
      <p className="error" role="alert">{error}</p>
      <button type="button" className="secondary" onClick={() => {
        setError('')
        setRevision(value => value + 1)
      }}>重试</button>
    </div> : !chapters ? <p className="panel empty" role="status">正在加载运营说明…</p> :
      <div className="admin-guide-layout">
        <nav className="panel admin-guide-index" aria-labelledby="admin-guide-index-title">
          <h2 id="admin-guide-index-title">目录</h2>
          <ul>{chapters.map(chapter => <li key={chapter.id}><a href={`#${chapter.id}`}>{chapter.title}</a></li>)}</ul>
        </nav>
        <article className="panel admin-guide-chapters" aria-label="运营说明正文">
          {chapters.map(({ id, title, steps, paragraphs }) => <section key={id} id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
            <h2 id={`${id}-title`}>{title}</h2>
            {steps && <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>}
            {paragraphs?.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </section>)}
        </article>
      </div>}
  </section>
}
