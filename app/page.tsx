'use client'
import {useCallback,useEffect,useState} from 'react'
import {browserDatabase} from './lib/supabase-browser'
import {FormInbox} from './components/form-inbox'
import {OrderDetail} from './components/order-detail'
import {Finance} from './components/finance'
import {Stock} from './components/stock'
import {ShippingReference} from './components/shipping-reference'
import {SettingsPanel} from './components/settings'
import {TaskForm,Input} from './components/task-form'
import {readAll} from './lib/data'
import {
  date,
  money,
  nextTask,
  stageTone,
  type Allocation,
  type Approval,
  type Incident,
  type Ledger,
  type Member,
  type Movement,
  type Order,
  type Period,
  type Rpc,
  type Settings,
  type Shipment,
  type Summary,
} from './lib/types'

type Tab =
  | 'Việc của tôi'
  | 'Tổng quan'
  | 'Đơn hàng'
  | 'Nhập đơn'
  | 'Kiểm tra Form'
  | 'Vận chuyển'
  | 'Sự cố'
  | 'Kho'
  | 'Tài chính'
  | 'Cấu hình'
  | 'Cước tham khảo'

const icons: Record<Tab, string> = {
  'Việc của tôi': '◷',
  'Tổng quan': '▦',
  'Đơn hàng': '▤',
  'Nhập đơn': '＋',
  'Kiểm tra Form': '✓',
  'Vận chuyển': '↗',
  'Sự cố': '!',
  'Kho': '▥',
  'Tài chính': '₫',
  'Cấu hình': '⚙',
  'Cước tham khảo': '↔',
}

const modeLabels: Record<Order['mode'], string> = {
  pickup: 'Nhận trực tiếp',
  local: 'Nội thành',
  carrier: 'Liên tỉnh',
}

const attentionStages = ['Chờ tiền', 'Chờ phân công', 'Tra hãng trước khi đặt', 'Chờ ảnh'] as const

const initialSettings: Settings = {
  unit_price: 170000,
  shipping_fee: 15000,
  team_rate: 30000,
  fund_rate: null,
}

function memberRoleLabel(me: Member | undefined): string {
  if (!me) return 'Thành viên'
  if (me.coordinator) return 'Điều phối'
  if (me.cashier) return 'Tài chính'
  if (me.stockkeeper) return 'Kho'
  return 'Thành viên'
}

export default function Page() {
  const [db] = useState(browserDatabase)
  const [uid, setUid] = useState('')
  const [authReady, setAuthReady] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState<Tab>('Việc của tôi')
  const [selected, setSelected] = useState(0)
  const [financeOrder, setFinanceOrder] = useState(0)
  const [orders, setOrders] = useState<Order[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [ledger, setLedger] = useState<Ledger[]>([])
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [shipments, setShipments] = useState<Shipment[]>([])
  const [movements, setMovements] = useState<Movement[]>([])
  const [inventory, setInventory] = useState<{item: string; amount: number}[]>([])
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [allocations, setAllocations] = useState<Allocation[]>([])
  const [periods, setPeriods] = useState<Period[]>([])
  const [settings, setSettings] = useState<Settings>(initialSettings)
  const [summaries, setSummaries] = useState<Summary[]>([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [phone, setPhone] = useState('')
  const [manualRequestId, setManualRequestId] = useState(() => crypto.randomUUID())
  const [manualMode, setManualMode] = useState<'local' | 'carrier' | 'pickup'>('local')
  const [manualQty, setManualQty] = useState(1)

  const me = members.find((m) => m.id === uid)

  const refresh = useCallback(async () => {
    if (!uid) return
    setLoading(true)
    try {
      const roster = await readAll<Member>(db, 'members')
      setMembers(roster)
      const self = roster.find((m) => m.id === uid)
      if (!self) {
        throw Error('Tài khoản chưa được thêm vào danh sách thành viên. Liên hệ quản trị để cấp quyền.')
      }
      const finance = self.coordinator || self.cashier
      const [o, i, s, m, inv, config, l, a, f, p, sum] = await Promise.all([
        readAll<Order>(db, 'orders'),
        readAll<Incident>(db, 'incidents'),
        readAll<Shipment>(db, 'shipments'),
        readAll<Movement>(db, 'movements'),
        readAll<{item: string; amount: number}>(db, 'inventory', 'item'),
        readAll<Settings>(db, 'workspace_settings', 'id'),
        finance ? readAll<Ledger>(db, 'ledger') : [],
        finance ? readAll<Approval>(db, 'refund_approvals') : [],
        finance ? readAll<Allocation>(db, 'fund_allocations') : [],
        finance ? readAll<Period>(db, 'reconciliation_periods') : [],
        finance ? readAll<Summary>(db, 'order_summary') : [],
      ])
      setOrders(o)
      setIncidents(i)
      setShipments(s)
      setMovements(m)
      setInventory(inv)
      setSettings(config[0] || initialSettings)
      setLedger(l)
      setApprovals(a)
      setAllocations(f)
      setPeriods(p)
      setSummaries(sum)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được dữ liệu')
    } finally {
      setLoading(false)
    }
  }, [db, uid])

  useEffect(() => {
    const {data} = db.auth.onAuthStateChange((_, session) => {
      setUid(session?.user.id || '')
      setAuthReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [db])

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 0)
    return () => clearTimeout(timer)
  }, [refresh])

  const rpc: Rpc = async (name, args) => {
    const {data, error} = await db.rpc(name, args)
    if (error) throw Error(error.message)
    await refresh()
    return data
  }

  const openOrder = (id: number) => {
    setSelected(id)
    setMessage('')
  }

  const navigate = (t: Tab) => {
    setTab(t)
    setSelected(0)
    setSearch('')
    setStatus('')
    if (t !== 'Tài chính') setFinanceOrder(0)
  }

  const tabs: Tab[] = [
    'Việc của tôi',
    'Tổng quan',
    'Đơn hàng',
    'Nhập đơn',
    ...(me?.coordinator ? (['Kiểm tra Form'] as Tab[]) : []),
    'Vận chuyển',
    'Sự cố',
    'Kho',
    'Cước tham khảo',
    ...(me?.coordinator || me?.cashier ? (['Tài chính'] as Tab[]) : []),
    ...(me?.coordinator ? (['Cấu hình'] as Tab[]) : []),
  ]

  const order = orders.find((o) => o.id === selected)
  const active = orders.filter((o) => nextTask(o) !== 'Đã hoàn tất')
  const myActiveCount = active.filter((o) => o.owner_id === uid).length
  const openIncidentsCount = incidents.filter((i) => !i.outcome).length

  const navCounts: Partial<Record<Tab, number>> = {
    'Việc của tôi': myActiveCount,
    'Đơn hàng': active.length,
    'Sự cố': openIncidentsCount,
  }

  const list = orders.filter(
    (o) =>
      (tab !== 'Việc của tôi' || (o.owner_id === uid && nextTask(o) !== 'Đã hoàn tất')) &&
      (!search ||
        [o.internal_code, o.recipient, o.phone, o.tracking || '']
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!status || o.stage === status),
  )

  const todayFormatted = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date())

  const manualTotal = manualQty * settings.unit_price + (manualMode === 'pickup' ? 0 : settings.shipping_fee)

  if (!authReady) {
    return (
      <main className="login-panel">
        <p role="status">Đang kiểm tra đăng nhập…</p>
      </main>
    )
  }

  if (!uid) {
    return (
      <div className="login-wrap">
        <section className="login-art">
          <span className="eyebrow">BẢO NGỌC & TEAM</span>
          <div>
            <div className="book-mark">B</div>
            <h1>Đơn sách, vận hành thật nhẹ nhàng.</h1>
            <p>Mọi đơn hàng, kiện sách và bước giao nhận trong cùng một nơi.</p>
          </div>
          <span className="login-foot">HUFLIT MENTORING</span>
        </section>
        <section className="login-panel">
          <span className="eyebrow">CHÀO MỪNG TRỞ LẠI</span>
          <h2>Đăng nhập</h2>
          <p>Dùng tài khoản thành viên đã được mời.</p>
          <TaskForm
            label="Vào workspace"
            onSave={async (v) => {
              const r = await db.auth.signInWithPassword({email: v.email, password: v.password})
              if (r.error) throw r.error
            }}
          >
            <Input label="Email" name="email" type="email" required />
            <Input label="Mật khẩu" name="password" type="password" required />
          </TaskForm>
        </section>
      </div>
    )
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <button type="button" className="brand" onClick={() => navigate('Việc của tôi')}>
          <span className="brand-icon">B</span>
          <span>
            Bảo Ngọc<small>BOOK OPERATIONS</small>
          </span>
        </button>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {tabs.map((t) => {
            const count = navCounts[t] ?? 0
            return (
              <button
                type="button"
                className={tab === t && !selected ? 'active' : ''}
                key={t}
                onClick={() => navigate(t)}
              >
                <span aria-hidden="true" className="nav-icon">
                  {icons[t]}
                </span>
                {t}
                {count > 0 ? (
                  <span aria-hidden="true" className="nav-count">
                    {count}
                  </span>
                ) : null}
              </button>
            )
          })}
        </nav>
        <div className="side-bottom">
          <span className="avatar">{me?.name[0] || 'T'}</span>
          <span className="user-label">
            {me?.name || 'Thành viên'}
            <small>{memberRoleLabel(me)}</small>
          </span>
          <button type="button" className="signout" aria-label="Đăng xuất" onClick={() => void db.auth.signOut()}>
            ↗
          </button>
        </div>
      </aside>

      <main className="content">
        <div className="mobile-brand">
          <span className="brand-icon">B</span>
          <span>Bảo Ngọc</span>
          <button type="button" onClick={() => void db.auth.signOut()}>
            Thoát
          </button>
        </div>

        <div className="topline">
          <div>
            <div className="crumb">
              WORKSPACE <span>/</span> {selected ? 'ĐƠN HÀNG' : tab.toUpperCase()}
            </div>
            <h1>{selected ? 'Chi tiết đơn hàng' : tab}</h1>
          </div>
          <div className="top-actions">
            <div className="top-date">
              Hôm nay
              <span>{todayFormatted}</span>
            </div>
            <button type="button" disabled={loading} className="subtle-button" onClick={() => void refresh()}>
              {loading ? 'Đang tải…' : 'Tải lại'}
            </button>
          </div>
        </div>

        {message ? (
          <div className="notice" role="alert">
            {message}
            <button type="button" aria-label="Đóng thông báo" onClick={() => setMessage('')}>
              ×
            </button>
          </div>
        ) : null}

        {!me ? (
          <p>Đang tải hồ sơ thành viên…</p>
        ) : selected && order ? (
          <>
            <button type="button" className="back-link" onClick={() => setSelected(0)}>
              ← Quay lại
            </button>
            <OrderDetail
              key={order.id}
              order={order}
              members={members}
              me={me}
              incidents={incidents.filter((i) => i.order_id === order.id)}
              shipments={shipments.filter((s) => s.order_id === order.id)}
              approvals={approvals.filter((a) => a.order_id === order.id)}
              db={db}
              rpc={rpc}
              onFinance={() => {
                setFinanceOrder(order.id)
                navigate('Tài chính')
              }}
            />
          </>
        ) : selected ? (
          <div className="card empty-state">
            <span aria-hidden="true">▤</span>
            <strong>Đơn không còn trong danh sách hoặc bạn không có quyền xem</strong>
            <button type="button" className="subtle-button" onClick={() => setSelected(0)}>
              Quay lại
            </button>
          </div>
        ) : (
          <>
            {tab === 'Tổng quan' && (
              <>
                <div className="stats-grid">
                  <section className="kpi-info">
                    <small>TỒN SÁCH BÁN ĐƯỢC</small>
                    <strong>{inventory.find((i) => i.item === 'Sách')?.amount ?? 0}</strong>
                    <span>Sẵn sàng xuất kho</span>
                  </section>
                  <section className="kpi-gold">
                    <small>ĐƠN CÒN VIỆC</small>
                    <strong>{active.length}</strong>
                    <span>Đang theo dõi xử lý</span>
                  </section>
                  <section className="kpi-danger">
                    <small>SỰ CỐ ĐANG MỞ</small>
                    <strong>{openIncidentsCount}</strong>
                    <span>Cần phối hợp giải quyết</span>
                  </section>
                  <section className="kpi-ok">
                    <small>SÁCH ĐÃ GIAO THÀNH CÔNG</small>
                    <strong>{orders.filter((o) => o.stage === 'Hoàn thành').reduce((s, o) => s + o.qty, 0)}</strong>
                    <span>Tổng quyển đã hoàn tất</span>
                  </section>
                </div>

                <section className="card attention-card">
                  <div className="card-title">
                    Cần chú ý
                    <span>{active.length} đơn đang hoạt động</span>
                  </div>
                  <div className="chip-row" role="group" aria-label="Lọc nhanh theo trạng thái">
                    <button
                      type="button"
                      className={`chip${status === '' ? ' chip-active' : ''}`}
                      onClick={() => setStatus('')}
                    >
                      Tất cả ({orders.length})
                    </button>
                    {attentionStages.map((stageName) => {
                      const count = orders.filter((o) => o.stage === stageName).length
                      return (
                        <button
                          key={stageName}
                          type="button"
                          className={`chip${status === stageName ? ' chip-active' : ''}`}
                          onClick={() => setStatus(status === stageName ? '' : stageName)}
                        >
                          {stageName} ({count})
                        </button>
                      )
                    })}
                  </div>
                </section>
              </>
            )}

            {['Việc của tôi', 'Tổng quan', 'Đơn hàng'].includes(tab) && (
              <>
                <div className="filter-row">
                  <input
                    aria-label="Tìm đơn"
                    placeholder="Tìm tên, SĐT, mã đơn hoặc vận đơn"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <select aria-label="Lọc tiến độ" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">Mọi tiến độ</option>
                    {Array.from(new Set(orders.map((o) => o.stage))).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <OrderList rows={list} onOpen={openOrder} />
              </>
            )}

            {tab === 'Nhập đơn' && (
              <section className="card intake-card">
                <div className="card-title">Tạo đơn từ tin nhắn</div>
                <label>
                  Tìm SĐT trước
                  <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[\s.()-]/g, ''))} />
                </label>
                {orders
                  .filter((o) => phone && o.phone === phone)
                  .map((o) => (
                    <button type="button" className="match-row" key={o.id} onClick={() => openOrder(o.id)}>
                      {o.internal_code} · {o.recipient} · {o.stage}
                    </button>
                  ))}
                <TaskForm
                  key={manualRequestId}
                  label="Tạo đơn mới"
                  onSave={async (v) => {
                    if (!phone) throw Error('Nhập SĐT')
                    if (v.mode !== 'pickup' && !v.address?.trim()) throw Error('Nhập địa chỉ giao hàng')
                    const id = await rpc('intake_manual', {
                      request_id: manualRequestId,
                      recipient: v.recipient,
                      phone,
                      qty: Number(v.qty),
                      mode: v.mode,
                      address: v.mode === 'pickup' ? '' : v.address || '',
                    })
                    if (typeof id === 'number') {
                      setManualRequestId(crypto.randomUUID())
                      setPhone('')
                      setManualMode('local')
                      setManualQty(1)
                      if (me.coordinator || me.cashier) {
                        openOrder(id)
                      } else {
                        setMessage(`Đã tạo đơn #${id}; chờ điều phối phân công.`)
                      }
                    }
                  }}
                >
                  <Input label="Tên người nhận" name="recipient" required />
                  <label>
                    Số quyển
                    <input
                      name="qty"
                      type="number"
                      min="1"
                      value={manualQty}
                      onChange={(e) => setManualQty(Math.max(1, Number(e.target.value) || 1))}
                      required
                    />
                  </label>
                  <label>
                    Cách nhận
                    <select
                      name="mode"
                      value={manualMode}
                      onChange={(e) => setManualMode(e.target.value as 'local' | 'carrier' | 'pickup')}
                    >
                      <option value="local">Giao nội thành TP.HCM</option>
                      <option value="carrier">Giao ngoại thành / liên tỉnh</option>
                      <option value="pickup">Nhận trực tiếp</option>
                    </select>
                  </label>
                  {manualMode !== 'pickup' ? (
                    <Input label="Địa chỉ (bắt buộc nếu giao tận nơi)" name="address" required />
                  ) : null}
                  <div className="summary-box">
                    <div>
                      <span>Tạm tính đơn</span>
                      <small>
                        {manualQty} × {money(settings.unit_price)} ·{' '}
                        {manualMode === 'pickup' ? '0đ phí giao' : `${money(settings.shipping_fee)} phí giao`}
                      </small>
                    </div>
                    <strong>{money(manualTotal)}</strong>
                  </div>
                  <label className="check">
                    <input type="checkbox" required />
                    Đã kiểm tra đơn có sẵn và xác nhận đây là lần mua mới
                  </label>
                </TaskForm>
              </section>
            )}

            {tab === 'Kiểm tra Form' && me.coordinator && (
              <FormInbox
                db={db}
                onOpen={async (id) => {
                  await refresh()
                  openOrder(id)
                }}
              />
            )}

            {tab === 'Cước tham khảo' && <ShippingReference db={db} rpc={rpc} canWrite={me.coordinator} />}

            {tab === 'Kho' && (
              <Stock inventory={inventory} movements={movements} canWrite={me.coordinator || me.stockkeeper} rpc={rpc} />
            )}

            {tab === 'Tài chính' && (me.coordinator || me.cashier) && (
              <Finance
                orders={orders}
                ledger={ledger}
                approvals={approvals}
                summaries={summaries}
                allocations={allocations}
                periods={periods}
                settings={settings}
                rpc={rpc}
                orderId={financeOrder}
                onOpen={openOrder}
                isCoordinator={me.coordinator}
              />
            )}

            {tab === 'Cấu hình' && me.coordinator && (
              <SettingsPanel settings={settings} members={members} rpc={rpc} db={db} />
            )}

            {tab === 'Vận chuyển' && (
              <section className="card">
                <div className="card-title">
                  Các lần giao
                  <span className="result-count">{shipments.length} vận đơn</span>
                </div>
                {shipments.length === 0 ? (
                  <div className="empty-state">
                    <span aria-hidden="true">↗</span>
                    <strong>Chưa có vận đơn nào</strong>
                    <p>Khách đến lấy được theo dõi tại Đơn hàng và không cần vận đơn.</p>
                  </div>
                ) : (
                  <>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Đơn</th>
                            <th>Hãng / mã</th>
                            <th>Cước</th>
                            <th>Bàn giao</th>
                            <th>Kết quả</th>
                          </tr>
                        </thead>
                        <tbody>
                          {shipments.map((s) => {
                            const linked = orders.find((o) => o.id === s.order_id)
                            const outcomeText = s.outcome || linked?.stage || 'Đang xử lý'
                            return (
                              <tr key={s.id}>
                                <td>
                                  <button type="button" className="text-button" onClick={() => openOrder(s.order_id)}>
                                    {linked?.internal_code || `#${s.order_id}`}
                                  </button>
                                </td>
                                <td>
                                  {s.carrier} · {s.tracking || 'Tự giao'}
                                </td>
                                <td>{money(s.freight)}</td>
                                <td>{date(s.handed_at)}</td>
                                <td>
                                  <span className={`meta-tag tone-${stageTone(outcomeText)}`}>{outcomeText}</span>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    <p>Khách đến lấy được theo dõi tại Đơn hàng và không cần vận đơn.</p>
                  </>
                )}
              </section>
            )}

            {tab === 'Sự cố' && (
              <section className="card">
                <div className="card-title">
                  Bàn giao sự cố
                  <span className="result-count">{incidents.length} sự cố</span>
                </div>
                {incidents.length === 0 ? (
                  <div className="empty-state">
                    <span aria-hidden="true">!</span>
                    <strong>Chưa có sự cố</strong>
                    <p>Các vấn đề phát sinh khi giao nhận hoặc hoàn hàng sẽ được theo dõi tại đây.</p>
                  </div>
                ) : (
                  incidents.map((i) => (
                    <div className="movement-row" key={i.id}>
                      <span>
                        <strong>
                          {i.reason}{' '}
                          <span className={`meta-tag tone-${stageTone(i.status)}`}>{i.status}</span>
                        </strong>
                        <small>
                          {orders.find((o) => o.id === i.order_id)?.internal_code} ·{' '}
                          {members.find((m) => m.id === i.handler)?.name} · Hạn {i.due}
                        </small>
                      </span>
                      <button type="button" className="subtle-button" onClick={() => openOrder(i.order_id)}>
                        Mở đơn
                      </button>
                    </div>
                  ))
                )}
              </section>
            )}
          </>
        )}
      </main>

      <nav className="mobile-tabs" aria-label="Điều hướng di động">
        {tabs.map((t) => {
          const count = navCounts[t] ?? 0
          return (
            <button
              type="button"
              key={t}
              className={tab === t && !selected ? 'active' : ''}
              onClick={() => navigate(t)}
            >
              <span aria-hidden="true">{icons[t]}</span>
              {t}
              {count > 0 ? (
                <span aria-hidden="true" className="nav-count">
                  {count}
                </span>
              ) : null}
            </button>
          )
        })}
      </nav>
    </div>
  )
}

function OrderList({rows, onOpen}: {rows: Order[]; onOpen: (id: number) => void}) {
  return (
    <section className="list-card">
      <div className="list-head">
        <h2>Đơn hàng và việc tiếp theo</h2>
        <span className="result-count">{rows.length} đơn</span>
      </div>
      {rows.length ? (
        rows.map((o) => {
          const taskText = nextTask(o)
          return (
            <button type="button" className="order-row" key={o.id} onClick={() => onOpen(o.id)}>
              <span className="order-initial">{o.recipient?.[0] || '?'}</span>
              <span className="order-main">
                <strong>{o.recipient}</strong>
                <small>
                  {o.phone} · {o.qty} quyển · {o.internal_code} · {modeLabels[o.mode]} · {money(o.total)}
                </small>
              </span>
              <span className={`row-status tone-${stageTone(taskText)}`}>{taskText}</span>
              <span className="row-arrow" aria-hidden="true">
                ↗
              </span>
            </button>
          )
        })
      ) : (
        <div className="empty-state">
          <span aria-hidden="true">▤</span>
          <strong>Không có đơn phù hợp</strong>
          <p>Kiểm tra bộ lọc hoặc chờ điều phối phân công.</p>
        </div>
      )}
    </section>
  )
}
