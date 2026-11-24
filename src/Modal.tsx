import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({ title, close, pending, children }: {
  title: string
  close: () => void
  pending: boolean
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  useLayoutEffect(() => { heading.current?.focus() }, [title])

  return <dialog ref={dialog} aria-labelledby="action-title" onCancel={event => {
    event.preventDefault()
    if (!pending) close()
  }}>
    <header className="dialog-header">
      <h2 id="action-title" ref={heading} tabIndex={-1}>{title}</h2>
      <button type="button" className="icon-button" aria-label="关闭" disabled={pending} onClick={close}><X size={18} /></button>
    </header>
    {children}
  </dialog>
}
