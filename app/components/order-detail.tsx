'use client'
import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import type { SupabaseClient } from '@supabase/supabase-js'
import { TaskForm, Input } from './task-form'
import {
  date,
  money,
  today,
  toLocalDateTimeInput,
  type Order,
  type Member,
  type Incident,
  type Shipment,
  type Approval,
  type Rpc,
} from '../lib/types'

type Tone = 'warn' | 'info' | 'ok' | 'danger' | 'muted'

const PICKUP_STEPS = ['Chờ tiền', 'Chờ phân công', 'Hẹn nhận', 'Hoàn thành'] as const
const DELIVERY_STEPS = [
  'Chờ tiền',
  'Chờ phân công',
  'Chờ xử lý',
  'Tra hãng trước khi đặt',
  'Chờ ảnh',
  'Chờ bàn giao',
  'Đang giao',
  'Hoàn thành',
] as const

function stageTone(stage: string): Tone {
  if (
    stage === 'Chờ tiền' ||
    stage === 'Chờ phân công' ||
    stage === 'Tra hãng trước khi đặt' ||
    stage === 'Cần kiểm tra' ||
    stage === 'Khách sửa phản hồi — cần kiểm tra'
  ) {
    return 'warn'
  }
  if (
    stage === 'Chờ xử lý' ||
    stage === 'Chờ ảnh' ||
    stage === 'Chờ bàn giao' ||
    stage === 'Hẹn nhận' ||
    stage === 'Đang giao'
  ) {
    return 'info'
  }
  if (
    stage === 'Hoàn thành' ||
    stage === 'Đã hoàn tất' ||
    stage === 'Đã tạo đơn' ||
    stage === 'Đã nhận đủ tiền' ||
    stage === 'Đã giải quyết'
  ) {
    return 'ok'
  }
  if (
    stage === 'Đang hoàn' ||
    stage === 'Đã hoàn' ||
    stage === 'Thiếu tiền' ||
    stage === 'Tiền dư'
  ) {
    return 'danger'
  }
  return 'muted'
}

export function OrderDetail({
  order: o,
  members,
  me,
  incidents,
  shipments,
  approvals,
  db,
  rpc,
  onFinance,
}: {
  order: Order
  members: Member[]
  me: Member
  incidents: Incident[]
  shipments: Shipment[]
  approvals: Approval[]
  db: SupabaseClient
  rpc: Rpc
  onFinance: () => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [savedPhoto, setSavedPhoto] = useState('')
  const [history, setHistory] = useState<{ at: string; actor: string; changes: Order }[]>([])
  const [message, setMessage] = useState('')
  const [evidence, setEvidence] = useState<{ reference: string | null; url: string | null }[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const canOperate = me.coordinator || o.owner_id === me.id

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [h, p, e] = await Promise.all([
        db
          .from('history')
          .select('at,actor,changes')
          .eq('order_id', o.id)
          .order('id', { ascending: false })
          .limit(100),
        o.photo
          ? db.storage.from('packing').createSignedUrl(o.photo, 300)
          : Promise.resolve({ data: null, error: null }),
        me.coordinator || me.cashier
          ? db.rpc('order_evidence_files', { k: o.id })
          : Promise.resolve({ data: [], error: null }),
      ])
      const files = await Promise.all(
        ((e.data || []) as { reference: string | null; storage_path: string | null }[]).map(
          async (f) => ({
            reference: f.reference,
            url: f.storage_path
              ? (await db.storage.from('form-evidence').createSignedUrl(f.storage_path, 300)).data
                  ?.signedUrl || null
              : null,
          })
        )
      )
      if (!cancelled) {
        setHistory(h.data || [])
        setSavedPhoto(p.data?.signedUrl || '')
        setEvidence(files)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [db, o.id, o.version, o.photo, me.coordinator, me.cashier])

  useEffect(() => {
    if (!file) {
      const timer = setTimeout(() => setPreview(''), 0)
      return () => clearTimeout(timer)
    }
    const url = URL.createObjectURL(file)
    const timer = setTimeout(() => setPreview(url), 0)
    return () => {
      clearTimeout(timer)
      URL.revokeObjectURL(url)
    }
  }, [file])

  const operate = (action: string, v: Record<string, unknown> = {}) =>
    rpc('operate', { k: o.id, action, v: { ...v, version: o.version } })

  const baseSteps = o.mode === 'pickup' ? PICKUP_STEPS : DELIVERY_STEPS
  const isReturn = o.stage === 'Đang hoàn' || o.stage === 'Đã hoàn'
  const steps = isReturn ? [...baseSteps.slice(0, -1), o.stage] : [...baseSteps]
  const activeIdx = steps.indexOf(o.stage)

  return (
    <>
      <div className="order-heading">
        <div>
          <span className="eyebrow">{o.internal_code}</span>
          <h2>{o.recipient}</h2>
          <p>
            {o.phone} · {o.address || 'Nhận trực tiếp'}
          </p>
        </div>
        <span className={`status-pill tone-${stageTone(o.stage)}`}>{o.stage}</span>
      </div>

      <div className="order-stepper" aria-label="Tiến độ đơn hàng">
        {steps.map((step, idx) => {
          const stepClass = isReturn
            ? idx < steps.length - 1
              ? 'step-done'
              : 'step-active tone-danger'
            : idx < activeIdx || (o.stage === 'Hoàn thành' && idx === activeIdx)
              ? 'step-done'
              : idx === activeIdx
                ? 'step-active'
                : 'step-pending'
          return (
            <div key={step} className={`step ${stepClass}`}>
              <span aria-hidden="true">
                {isReturn && idx === steps.length - 1 ? '!' : idx + 1}
              </span>
              <small>{step}</small>
            </div>
          )
        })}
      </div>

      <div className="detail-grid">
        <section className="card">
          <div className="card-title">Thông tin và thanh toán</div>
          <div className="facts">
            <div>
              <small>SỐ QUYỂN</small>
              <strong>{o.qty}</strong>
            </div>
            <div>
              <small>CẦN THU</small>
              <strong>{money(o.total)}</strong>
            </div>
            <div>
              <small>THANH TOÁN</small>
              <strong>{o.payment_status}</strong>
            </div>
            <div>
              <small>PHỤ TRÁCH</small>
              <strong>
                {members.find((m) => m.id === o.owner_id)?.name || 'Chưa phân công'}
              </strong>
            </div>
          </div>
          {o.note && <p>{o.note}</p>}
          {(me.coordinator || me.cashier) && evidence.length > 0 && (
            <div className="evidence-list">
              {evidence.map((e, i) =>
                e.url ? (
                  <a
                    key={i}
                    className="evidence-pill"
                    href={e.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Xem minh chứng chuyển khoản
                  </a>
                ) : e.reference && /^https?:\/\//.test(e.reference) ? (
                  <a
                    key={i}
                    className="evidence-pill"
                    href={e.reference}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Mở minh chứng gốc
                  </a>
                ) : (
                  <p key={i} className="evidence-pill tone-muted">
                    Tham chiếu minh chứng gốc: {e.reference}. Nếu ảnh chưa sao chép được,
                    tra phản hồi Form hoặc hỏi người giữ Drive.
                  </p>
                )
              )}
            </div>
          )}
          {(me.coordinator || me.cashier) && (
            <button onClick={onFinance}>Ghi nhận / đối soát tiền</button>
          )}
          {canOperate &&
            ['Chờ tiền', 'Chờ phân công', 'Chờ xử lý', 'Hẹn nhận'].includes(o.stage) && (
              <details>
                <summary>Sửa liên hệ và lịch hẹn</summary>
                <TaskForm
                  key={o.version}
                  onSave={(v) => {
                    if (o.mode !== 'pickup' && !v.address?.trim())
                      throw Error('Đơn giao tận nơi cần có địa chỉ')
                    return operate('edit', {
                      ...v,
                      appointment: v.appointment
                        ? new Date(v.appointment).toISOString()
                        : '',
                    })
                  }}
                >
                  <Input
                    label="Tên người nhận"
                    name="recipient"
                    value={o.recipient}
                    required
                  />
                  <Input label="SĐT" name="phone" value={o.phone} required />
                  <Input label="Địa chỉ" name="address" value={o.address} />
                  <Input label="Ghi chú" name="note" value={o.note} />
                  <Input
                    label="Lịch hẹn (giờ địa phương)"
                    name="appointment"
                    type="datetime-local"
                    value={toLocalDateTimeInput(o.appointment)}
                  />
                  <p>Lịch hẹn hiện tại: {date(o.appointment)}</p>
                </TaskForm>
              </details>
            )}
        </section>

        <section className="card action-card">
          <div className="card-title">Bước tiếp theo</div>
          {!canOperate ? (
            <p>Người phụ trách hoặc điều phối xử lý bước này.</p>
          ) : (
            <>
              {o.stage === 'Chờ tiền' && (
                <p>
                  Chờ người có quyền tài chính ghi nhận giao dịch ngân hàng. Ảnh chuyển
                  khoản chỉ là chứng từ hỗ trợ.
                </p>
              )}
              {me.coordinator &&
                ['Chờ phân công', 'Chờ xử lý', 'Hẹn nhận'].includes(o.stage) && (
                  <TaskForm onSave={(v) => operate('assign', v)} label="Phân công">
                    <label>
                      Người phụ trách
                      <select
                        name="owner"
                        defaultValue={o.owner_id || ''}
                        required
                      >
                        <option value="">Chọn thành viên</option>
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} {m.route ? `· ${m.route}` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  </TaskForm>
                )}
              {o.stage === 'Chờ xử lý' && (
                <TaskForm
                  onSave={(v) => {
                    const freight = Number(v.freight || 0)
                    return operate('claim', {
                      ...v,
                      freight: Number.isFinite(freight) ? freight : 0,
                    })
                  }}
                  label="Nhận xử lý"
                >
                  <label>
                    Cách giao
                    <select name="delivery_method">
                      <option value="carrier">Đặt hãng vận chuyển</option>
                      <option value="team">Team tự giao</option>
                    </select>
                  </label>
                  <Input
                    label="Cước tương đương nếu team tự giao"
                    name="freight"
                    type="number"
                    min="0"
                    value="0"
                  />
                </TaskForm>
              )}
              {o.stage === 'Tra hãng trước khi đặt' && (
                <TaskForm onSave={(v) => operate('label', v)} label="Lưu vận đơn">
                  <p>
                    Tra lịch sử hãng theo SĐT, địa chỉ và ngày đặt. Người gửi trả cước, COD
                    0đ.
                  </p>
                  <Input label="Hãng" name="carrier" required />
                  <Input label="Mã vận đơn" name="tracking" required />
                  <Input
                    label="Cước thực tế"
                    name="freight"
                    type="number"
                    min="0"
                    required
                  />
                  <label className="check">
                    <input type="checkbox" name="checked" value="true" required />
                    Đã tra lịch sử và xác nhận mã này là kiện cần xử lý
                  </label>
                </TaskForm>
              )}
              {o.stage === 'Chờ ảnh' && (
                <TaskForm
                  label="Lưu ảnh đã kiểm tra"
                  onSave={async (v) => {
                    if (!file) throw Error('Chọn ảnh đóng gói')
                    if (file.size > 8388608) throw Error('Ảnh tối đa 8 MB')
                    const path = o.id + '/' + crypto.randomUUID()
                    const r = await db.storage.from('packing').upload(path, file)
                    if (r.error) throw r.error
                    try {
                      await operate('photo', { ...v, path })
                      setFile(null)
                      setPreview('')
                      if (fileInputRef.current) fileInputRef.current.value = ''
                    } catch (error) {
                      await db.storage.from('packing').remove([path])
                      throw error
                    }
                  }}
                >
                  <div className="upload-box">
                    <label>
                      <span>Ảnh nhãn, đủ sách và hộp mở</span>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        required
                        onChange={(e) => {
                          const next = e.target.files?.[0] || null
                          setFile(next)
                          if (!next) setPreview('')
                        }}
                      />
                    </label>
                    {preview && (
                      <Image
                        unoptimized
                        width={800}
                        height={600}
                        className="packing-preview"
                        src={preview}
                        alt="Ảnh đóng gói đang chọn"
                      />
                    )}
                    {(file || preview) && (
                      <button
                        type="button"
                        className="subtle-button"
                        onClick={() => {
                          setFile(null)
                          setPreview('')
                          if (fileInputRef.current) fileInputRef.current.value = ''
                        }}
                      >
                        Chọn lại ảnh
                      </button>
                    )}
                  </div>
                  <label className="check">
                    <input type="checkbox" name="checked" value="true" required />
                    Đã xem ảnh, kiểm đủ sách và đúng nhãn
                  </label>
                </TaskForm>
              )}
              {['Hẹn nhận', 'Chờ bàn giao'].includes(o.stage) && (
                <TaskForm
                  onSave={() => operate('hand')}
                  label={
                    o.mode === 'pickup'
                      ? 'Đã trao sách cho khách'
                      : 'Đã bàn giao cho shipper'
                  }
                >
                  <p>
                    Chỉ xác nhận sau khi đã trao sách thực tế. Kho sẽ tự trừ một lần.
                  </p>
                </TaskForm>
              )}
              {o.stage === 'Đang giao' && (
                <TaskForm
                  onSave={(v) => operate('finish', v)}
                  label="Xác nhận khách đã nhận"
                >
                  <Input
                    label="Ngày khách thực nhận"
                    name="received"
                    type="date"
                    value={today()}
                    required
                  />
                </TaskForm>
              )}
              {['Hoàn thành', 'Đang hoàn', 'Đã hoàn'].includes(o.stage) && (
                <p>
                  {o.stage === 'Hoàn thành'
                    ? `Đã nhận: ${date(o.received)}`
                    : o.stage === 'Đang hoàn'
                      ? 'Chờ hàng về để kiểm đếm tại phần Sự cố.'
                      : 'Đối soát tiền hoàn riêng với hàng về kho.'}
                </p>
              )}
            </>
          )}
        </section>

        <section className="card">
          <div className="card-title">Vận chuyển và ảnh</div>
          <p>
            {o.carrier || 'Chưa có hãng'} · {o.tracking || o.internal_code} ·{' '}
            {o.freight === null ? 'Chưa ghi cước' : money(o.freight)}
          </p>
          {savedPhoto && (
            <a href={savedPhoto} target="_blank" rel="noreferrer">
              <Image
                unoptimized
                width={800}
                height={600}
                className="packing-preview"
                src={savedPhoto}
                alt="Ảnh đóng gói đã lưu"
              />
            </a>
          )}
          {shipments.map((s) => (
            <p key={s.id}>
              {s.carrier} · {s.tracking || 'Team tự giao'} · {money(s.freight)} ·{' '}
              {s.outcome || 'Đang xử lý'}
            </p>
          ))}
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  `Team đã gửi ${o.qty} quyển qua ${o.carrier || 'đội giao'}, mã ${o.tracking || o.internal_code}. Bạn đã thanh toán trước nên không cần trả thêm khi nhận sách.`
                )
                setMessage('Đã sao chép tin nhắn')
              } catch {
                setMessage('Không sao chép được; bạn có thể lấy thông tin ở trên.')
              }
            }}
          >
            Sao chép thông báo giao hàng
          </button>
          {message && <p role="status">{message}</p>}
        </section>

        <section className="card">
          <div className="card-title">Sự cố và hàng hoàn</div>
          {canOperate && (
            <TaskForm onSave={(v) => operate('issue', v)} label="Tạo sự cố">
              <Input label="Vấn đề" name="reason" required />
              <Input label="Hạn phản hồi" name="due" type="date" required />
              <label>
                Người theo dõi
                <select name="handler" defaultValue={me.id}>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            </TaskForm>
          )}
          {incidents.map((i) => (
            <article key={i.id} className="case-form">
              <strong>
                {i.reason} · {i.status}
              </strong>
              <p>
                {members.find((m) => m.id === i.handler)?.name} · Hạn {i.due} · {i.notes}{' '}
                {i.outcome}
              </p>
              {!i.outcome && (canOperate || i.handler === me.id) && (
                <ResolveIncidentForm
                  incidentId={i.id}
                  orderQty={o.qty}
                  rpc={rpc}
                />
              )}
            </article>
          ))}
        </section>

        {(me.coordinator || me.cashier) && (
          <section className="card">
            <div className="card-title">Hoàn tiền</div>
            <p>Hàng về kho và chuyển tiền hoàn là hai bước độc lập.</p>
            {me.coordinator && (
              <TaskForm
                onSave={(v) =>
                  rpc('approve_refund', {
                    k: o.id,
                    amount: Number(v.amount),
                    reason: v.reason,
                  })
                }
                label="Duyệt khoản hoàn"
              >
                <Input
                  label="Số tiền được duyệt"
                  name="amount"
                  type="number"
                  min="1"
                  required
                />
                <Input
                  label="Lý do / phương án đã thống nhất"
                  name="reason"
                  required
                />
              </TaskForm>
            )}
            {approvals.map((a) => (
              <p key={a.id}>
                Duyệt #{a.id}: {money(a.amount)} · {a.reason} ·{' '}
                {a.ledger_id ? 'Đã ghi thực chi' : 'Chờ chuyển tiền'}
              </p>
            ))}
          </section>
        )}

        <section className="card">
          <div className="card-title">Lịch sử cập nhật</div>
          {history.length === 0 ? (
            <div className="empty-state">
              <p>Chưa có lịch sử cập nhật.</p>
            </div>
          ) : (
            <div className="timeline">
              {history.map((h, i) => (
                <div key={i} className="timeline-item">
                  <i aria-hidden="true" />
                  <div>
                    <strong>
                      {members.find((m) => m.id === h.actor)?.name || 'Hệ thống'} ·{' '}
                      <span className={`meta-tag tone-${stageTone(h.changes.stage)}`}>
                        {h.changes.stage}
                      </span>
                    </strong>
                    <p>
                      {date(h.at)} · {h.changes.payment_status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  )
}

function ResolveIncidentForm({
  incidentId,
  orderQty,
  rpc,
}: {
  incidentId: number
  orderQty: number
  rpc: Rpc
}) {
  const [result, setResult] = useState('Đã xử lý')
  return (
    <TaskForm
      onSave={(v) =>
        rpc('resolve_case', {
          case_id: incidentId,
          result,
          saleable: result === 'Hoàn hàng' ? Number(v.saleable || 0) : 0,
          damaged: result === 'Hoàn hàng' ? Number(v.damaged || 0) : 0,
        })
      }
      label="Lưu kết quả"
    >
      <label>
        Kết quả
        <select
          name="result"
          value={result}
          onChange={(e) => setResult(e.target.value)}
        >
          <option value="Đã xử lý">Đã xử lý</option>
          <option value="Giao lại">Đã thống nhất hãng giao lại trên mã hiện có</option>
          <option value="Đang hoàn">Đang hoàn</option>
          <option value="Hoàn hàng">Đã nhận và kiểm đếm hàng hoàn</option>
        </select>
      </label>
      {result === 'Hoàn hàng' && (
        <>
          <p>Tổng sách bán lại + hỏng phải bằng {orderQty} quyển.</p>
          <Input
            label="Số sách hoàn bán lại được"
            name="saleable"
            type="number"
            min="0"
            value="0"
          />
          <Input
            label="Số sách hoàn bị hỏng"
            name="damaged"
            type="number"
            min="0"
            value="0"
          />
        </>
      )}
    </TaskForm>
  )
}
