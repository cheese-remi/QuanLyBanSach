'use client'
import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

type Answer = {
  itemId: string
  title: string
  type: string
  value: string | string[]
  choices?: string[]
}

type Submission = {
  id: number
  form_id: string
  response_id: string
  submitted_at: string
  status: string
  order_id: number | null
  payload: { answers?: Answer[] } | null
}

type Revision = {
  id: number
  submission_id: number
  payload: { answers?: Answer[] } | null
  received_at: string
}

type Mapping = {
  recipient?: string
  phone?: string
  qty?: string
  mode?: string
  proof?: string
  address?: string[]
  modes?: Record<string, string>
}

type Source = {
  form_id: string
  name: string
  mapping: Mapping
  mapping_version: number
  last_received_at: string
  last_sync_at: string | null
  catalog: Answer[]
}

type DiffKind = 'changed' | 'added' | 'removed'
type Tone = 'warn' | 'info' | 'ok' | 'danger' | 'muted'

type AnswerDiff = {
  itemId: string
  title: string
  kind: DiffKind
  before: string
  after: string
}

const fields = [
  ['recipient', 'Tên người nhận'],
  ['phone', 'Số điện thoại'],
  ['qty', 'Số quyển'],
  ['mode', 'Cách nhận'],
  ['proof', 'Minh chứng'],
] as const

const PENDING_REVISION_STATUS = 'Khách sửa phản hồi — cần kiểm tra'

function stageTone(status: string): Tone {
  if (status === 'Cần kiểm tra' || status === PENDING_REVISION_STATUS) {
    return 'warn'
  }
  if (status === 'Đã tạo đơn') {
    return 'ok'
  }
  return 'muted'
}

function formatAnswerValue(value: string | string[] | undefined): string {
  if (value === undefined || value === null) return ''
  return Array.isArray(value) ? value.join(', ') : String(value)
}

function answersEqual(a: Answer, b: Answer): boolean {
  if (Array.isArray(a.value) || Array.isArray(b.value)) {
    const left = Array.isArray(a.value) ? a.value : [String(a.value)]
    const right = Array.isArray(b.value) ? b.value : [String(b.value)]
    return left.length === right.length && left.every((val, idx) => val === right[idx])
  }
  return String(a.value) === String(b.value)
}

function diffAnswers(previousAnswers: Answer[], currentAnswers: Answer[]): AnswerDiff[] {
  const prevById = new Map(previousAnswers.map((a) => [a.itemId, a]))
  const currById = new Map(currentAnswers.map((a) => [a.itemId, a]))
  const diffs: AnswerDiff[] = []

  for (const curr of currentAnswers) {
    const prev = prevById.get(curr.itemId)
    if (!prev) {
      diffs.push({
        itemId: curr.itemId,
        title: curr.title,
        kind: 'added',
        before: '',
        after: formatAnswerValue(curr.value),
      })
    } else if (!answersEqual(prev, curr)) {
      diffs.push({
        itemId: curr.itemId,
        title: curr.title || prev.title,
        kind: 'changed',
        before: formatAnswerValue(prev.value),
        after: formatAnswerValue(curr.value),
      })
    }
  }

  for (const prev of previousAnswers) {
    if (!currById.has(prev.itemId)) {
      diffs.push({
        itemId: prev.itemId,
        title: prev.title,
        kind: 'removed',
        before: formatAnswerValue(prev.value),
        after: '',
      })
    }
  }

  return diffs
}

export function FormInbox({
  db,
  onOpen,
}: {
  db: SupabaseClient
  onOpen: (id: number) => void
}) {
  const [sources, setSources] = useState<Source[]>([])
  const [rows, setRows] = useState<Submission[]>([])
  const [revisions, setRevisions] = useState<Record<number, Revision[]>>({})
  const [revisionError, setRevisionError] = useState('')
  const [source, setSource] = useState('')
  const [mapping, setMapping] = useState<Mapping>({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const [offset, setOffset] = useState(0)

  const load = useCallback(async () => {
    const [s, r] = await Promise.all([
      db.from('form_sources').select('*').order('name'),
      db
        .from('form_submissions')
        .select('*')
        .order('id', { ascending: false })
        .range(offset, offset + 49),
    ])
    if (s.error || r.error) {
      setMessage((s.error || r.error)!.message)
      return
    }
    const submissionRows = (r.data || []) as Submission[]
    const ids = submissionRows.map((row) => row.id)
    let grouped: Record<number, Revision[]> = {}
    let revWarning = ''

    if (ids.length > 0) {
      const rev = await db
        .from('form_response_revisions')
        .select('id,submission_id,payload,received_at')
        .in('submission_id', ids)
        .order('id', { ascending: false })
      if (rev.error) {
        revWarning = rev.error.message
      } else {
        grouped = ((rev.data || []) as Revision[]).reduce<Record<number, Revision[]>>(
          (acc, item) => {
            if (!acc[item.submission_id]) acc[item.submission_id] = []
            acc[item.submission_id].push(item)
            return acc
          },
          {}
        )
      }
    }

    setSources((s.data || []) as Source[])
    setRows(submissionRows)
    setRevisions(grouped)
    setRevisionError(revWarning)
  }, [db, offset])

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0)
    return () => clearTimeout(timer)
  }, [load])

  const sourceConfig = sources.find((s) => s.form_id === source)
  const activeSyncSource = sourceConfig || sources[0]
  const questions = Array.from(
    new Map(
      [
        ...rows
          .filter((r) => r.form_id === source)
          .flatMap((r) => r.payload?.answers ?? []),
        ...(sourceConfig?.catalog || []),
      ].map((a) => [a.itemId, a])
    ).values()
  )
  const modeQuestion = questions.find((a) => a.itemId === mapping.mode)
  const modes = Array.from(
    new Set([
      ...(modeQuestion?.choices || []),
      ...rows
        .filter((r) => r.form_id === source)
        .flatMap((r) =>
          (r.payload?.answers ?? [])
            .filter((a) => a.itemId === mapping.mode)
            .map((a) => String(a.value))
        ),
    ])
  )

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await db.rpc('configure_form', {
        source_id: source,
        field_mapping: mapping,
      })
      if (r.error) throw r.error
      setMessage('Đã lưu ánh xạ. Có thể xử lý lại phản hồi chưa tạo đơn.')
      await load()
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function process(id: number) {
    setBusy(true)
    try {
      const r = await db.rpc('process_form', { submission_id: id })
      if (r.error) throw r.error
      setMessage(
        r.data
          ? 'Đã tạo đơn'
          : 'Chưa đủ dữ liệu: kiểm tra ánh xạ, số quyển, cách nhận và địa chỉ.'
      )
      await load()
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const scopedRows = rows.filter((r) => !source || r.form_id === source)
  const visibleRows = scopedRows.filter((r) => !filter || r.status === filter)

  const summaryItems = [
    {
      label: 'Tất cả',
      value: '',
      count: scopedRows.length,
      tone: 'muted' as Tone,
    },
    {
      label: 'Cần kiểm tra',
      value: 'Cần kiểm tra',
      count: scopedRows.filter((r) => r.status === 'Cần kiểm tra').length,
      tone: 'warn' as Tone,
    },
    {
      label: 'Khách sửa phản hồi',
      value: PENDING_REVISION_STATUS,
      count: scopedRows.filter((r) => r.status === PENDING_REVISION_STATUS).length,
      tone: 'warn' as Tone,
    },
    {
      label: 'Đã tạo đơn',
      value: 'Đã tạo đơn',
      count: scopedRows.filter((r) => r.status === 'Đã tạo đơn').length,
      tone: 'ok' as Tone,
    },
  ]

  return (
    <div className="stack">
      <section className="card">
        <div className="card-title">
          Kiểm tra Google Form{' '}
          <button
            type="button"
            className="subtle-button"
            disabled={busy}
            onClick={() => void load()}
          >
            Tải lại
          </button>
        </div>
        {message && <p role="status">{message}</p>}
        {sources.length === 0 && (
          <div className="empty-state">
            <p>
              Chưa có phản hồi hoặc tài khoản không có quyền điều phối. Phản hồi
              xuất hiện sau khi kết nối Apps Script.
            </p>
          </div>
        )}
        {activeSyncSource && (
          <div
            className={`sync-badge${
              activeSyncSource.last_sync_at ? ' sync-badge-ok' : ''
            }`}
          >
            <span>
              Lần kiểm tra đồng bộ gần nhất:{' '}
              <strong>
                {activeSyncSource.last_sync_at
                  ? new Date(activeSyncSource.last_sync_at).toLocaleString('vi-VN')
                  : 'Chưa có'}
              </strong>
            </span>
            <span>
              Phản hồi nhận gần nhất:{' '}
              <strong>
                {activeSyncSource.last_received_at
                  ? new Date(activeSyncSource.last_received_at).toLocaleString(
                      'vi-VN'
                    )
                  : 'Chưa có'}
              </strong>
            </span>
          </div>
        )}
        <label>
          Form
          <select
            value={source}
            onChange={(e) => {
              setSource(e.target.value)
              setMapping(
                sources.find((s) => s.form_id === e.target.value)?.mapping || {}
              )
            }}
          >
            <option value="">Chọn Form để cấu hình</option>
            {sources.map((s) => (
              <option key={s.form_id} value={s.form_id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {source && (
          <form className="stack" onSubmit={save}>
            <div className="mapping-grid">
              {fields.map(([key, label]) => (
                <label key={key}>
                  {label}
                  <select
                    required={key !== 'proof'}
                    value={mapping[key] || ''}
                    onChange={(e) =>
                      setMapping({ ...mapping, [key]: e.target.value })
                    }
                  >
                    <option value="">Chọn câu hỏi</option>
                    {questions.map((q) => (
                      <option key={q.itemId} value={q.itemId}>
                        {q.title} · {q.itemId}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <fieldset className="form-fields">
              <legend>Các phần địa chỉ, theo thứ tự ghép</legend>
              <div className="checkbox-grid">
                {questions
                  .filter((q) => q.type !== 'FILE_UPLOAD')
                  .map((q) => (
                    <label key={q.itemId} className="check">
                      <input
                        type="checkbox"
                        checked={(mapping.address || []).includes(q.itemId)}
                        onChange={(e) =>
                          setMapping({
                            ...mapping,
                            address: e.target.checked
                              ? [...(mapping.address || []), q.itemId]
                              : (mapping.address || []).filter(
                                  (id) => id !== q.itemId
                                ),
                          })
                        }
                      />
                      <span>{q.title}</span>
                    </label>
                  ))}
              </div>
            </fieldset>
            {modeQuestion && modes.length > 0 && (
              <div className="mapping-grid">
                {modes.map((value) => (
                  <label key={value}>
                    {value}
                    <select
                      required
                      value={mapping.modes?.[value] || ''}
                      onChange={(e) =>
                        setMapping({
                          ...mapping,
                          modes: { ...mapping.modes, [value]: e.target.value },
                        })
                      }
                    >
                      <option value="">Chọn cách xử lý</option>
                      <option value="pickup">Nhận trực tiếp</option>
                      <option value="local">Giao nội thành</option>
                      <option value="carrier">Giao ngoại thành / liên tỉnh</option>
                    </select>
                  </label>
                ))}
              </div>
            )}
            <button disabled={busy}>Lưu phiên bản ánh xạ</button>
          </form>
        )}
      </section>

      <section className="card">
        <div className="card-title">
          Phản hồi gần đây
          <span className="result-count">{visibleRows.length} phản hồi</span>
        </div>
        <div
          className="summary-strip chip-row"
          role="group"
          aria-label="Tóm tắt trạng thái phản hồi"
        >
          {summaryItems.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`chip${filter === item.value ? ' chip-active' : ''}`}
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
            >
              <span>{item.label}</span>
              <strong className={`meta-tag tone-${item.tone}`}>
                {item.count}
              </strong>
            </button>
          ))}
        </div>
        <div className="filter-row">
          <select
            aria-label="Lọc trạng thái"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Mọi trạng thái</option>
            <option>Cần kiểm tra</option>
            <option>Đã tạo đơn</option>
            <option>{PENDING_REVISION_STATUS}</option>
          </select>
        </div>
        {revisionError && (
          <p className="form-error">
            Không tải được lịch sử chỉnh sửa phản hồi: {revisionError}
          </p>
        )}
        {visibleRows.length === 0 ? (
          <div className="empty-state">
            <strong>Chưa có phản hồi phù hợp</strong>
            <p>
              Đổi bộ lọc trạng thái hoặc bấm Tải lại để kiểm tra phản hồi mới từ
              Google Form.
            </p>
          </div>
        ) : (
          visibleRows.map((r) => {
            const submissionRevisions = revisions[r.id] || []
            const latestPrevious = submissionRevisions[0]
            const currentAnswers = r.payload?.answers ?? []
            const diffs = latestPrevious
              ? diffAnswers(latestPrevious.payload?.answers ?? [], currentAnswers)
              : []
            const isPendingRevision = r.status === PENDING_REVISION_STATUS

            return (
              <article className="case-form" key={r.id}>
                <div className="revision-diff-head">
                  <strong>
                    {new Date(r.submitted_at).toLocaleString('vi-VN')}
                  </strong>
                  <span className={`meta-tag tone-${stageTone(r.status)}`}>
                    {r.status}
                  </span>
                </div>
                {latestPrevious && (
                  <div
                    className={`revision-diff${
                      isPendingRevision ? ' revision-diff-pending' : ''
                    }`}
                  >
                    <div className="revision-diff-head">
                      <strong>
                        {isPendingRevision
                          ? 'Khách đã sửa phản hồi — cần đối chiếu thay đổi'
                          : 'So sánh với bản phản hồi trước'}
                      </strong>
                      <span>
                        Bản trước lưu lúc{' '}
                        {new Date(latestPrevious.received_at).toLocaleString(
                          'vi-VN'
                        )}
                      </span>
                    </div>
                    {diffs.length === 0 ? (
                      <p className="diff-empty">
                        Không có thay đổi ở các câu trả lời so với bản liền trước.
                      </p>
                    ) : (
                      <ul className="diff-list">
                        {diffs.map((d) => (
                          <li
                            key={`${d.kind}-${d.itemId}`}
                            className={`diff-item diff-${d.kind}`}
                          >
                            <div className="diff-title">
                              <span className="diff-badge">
                                {d.kind === 'changed'
                                  ? 'Đã sửa'
                                  : d.kind === 'added'
                                    ? 'Thêm mới'
                                    : 'Đã xóa'}
                              </span>
                              <b>{d.title}</b>
                            </div>
                            <div className="diff-values">
                              {d.kind !== 'added' && (
                                <div className="diff-row diff-before">
                                  <span>Trước:</span>
                                  <del>{d.before || '(trống)'}</del>
                                </div>
                              )}
                              {d.kind !== 'removed' && (
                                <div className="diff-row diff-after">
                                  <span>Sau:</span>
                                  <ins>{d.after || '(trống)'}</ins>
                                </div>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                    <details className="revision-history">
                      <summary>
                        Lịch sử các bản phản hồi trước (
                        {submissionRevisions.length})
                      </summary>
                      <div className="revision-history-list">
                        {submissionRevisions.map((rev, idx) => (
                          <div key={rev.id} className="revision-entry">
                            <strong>
                              Bản lưu #{submissionRevisions.length - idx} ·{' '}
                              {new Date(rev.received_at).toLocaleString('vi-VN')}
                            </strong>
                            {(rev.payload?.answers ?? []).map((a) => (
                              <p key={a.itemId}>
                                <b>{a.title}: </b>
                                {formatAnswerValue(a.value) || '(trống)'}
                              </p>
                            ))}
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                )}
                <details>
                  <summary>Xem phản hồi gốc</summary>
                  {currentAnswers.map((a) => (
                    <p key={a.itemId}>
                      <b>{a.title}: </b>
                      {formatAnswerValue(a.value)}
                    </p>
                  ))}
                </details>
                <div className="form-actions">
                  {r.order_id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpen(r.order_id!)}
                      >
                        Mở đơn #{r.order_id}
                      </button>
                      {isPendingRevision && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true)
                            try {
                              const result = await db.rpc(
                                'acknowledge_form_revision',
                                { submission_id: r.id }
                              )
                              setMessage(
                                result.error
                                  ? result.error.message
                                  : 'Đã ghi nhận đối chiếu thay đổi với đơn'
                              )
                              await load()
                            } catch (err) {
                              setMessage((err as Error).message)
                            } finally {
                              setBusy(false)
                            }
                          }}
                        >
                          Đã đối chiếu và xử lý thay đổi trên đơn
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void process(r.id)}
                    >
                      Kiểm tra và tạo đơn
                    </button>
                  )}
                </div>
              </article>
            )
          })
        )}
        <div className="assign-row">
          <button
            type="button"
            disabled={offset === 0 || busy}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            Trang trước
          </button>
          <button
            type="button"
            disabled={rows.length < 50 || busy}
            onClick={() => setOffset(offset + 50)}
          >
            Trang sau
          </button>
        </div>
      </section>
    </div>
  )
}
