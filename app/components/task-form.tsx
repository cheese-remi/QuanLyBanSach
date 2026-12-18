'use client'
import {useState,type ReactNode} from 'react'

export function TaskForm({
  children,
  onSave,
  label = 'Lưu',
  className = 'stack',
}: {
  children: ReactNode
  onSave: (data: Record<string, string>) => Promise<unknown>
  label?: string
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  return (
    <form
      className={className}
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
        setBusy(true)
        setError('')
        setDone('')
        try {
          await onSave(f)
          setDone('Đã lưu')
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Không lưu được')
        } finally {
          setBusy(false)
        }
      }}
    >
      <fieldset disabled={busy} className="form-fields">
        {children}
      </fieldset>
      <button disabled={busy} type="submit">
        {busy ? 'Đang lưu…' : label}
      </button>
      {error ? (
        <p role="alert" className="form-error-box">
          {error}
        </p>
      ) : null}
      {done ? (
        <p role="status" className="form-success">
          {done}
        </p>
      ) : null}
    </form>
  )
}

export function Input({
  label,
  name,
  type = 'text',
  value,
  required = false,
  min,
}: {
  label: string
  name: string
  type?: string
  value?: string | number
  required?: boolean
  min?: string | number
}) {
  return (
    <label>
      {label}
      <input name={name} type={type} defaultValue={value} required={required} min={min} />
    </label>
  )
}
