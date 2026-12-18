'use client'
import {useState} from 'react'
import {Input,TaskForm} from './task-form'
import {money,today,type Ledger,type Order,type Approval,type Summary,type Allocation,type Period,type Settings,type Rpc} from '../lib/types'
const labels:Record<Ledger['kind'],string>={payment:'Khách trả tiền sách',income:'Thu khác',expense:'Chi phí',refund:'Hoàn tiền khách',fund_transfer:'Chuyển quỹ'}
export function Finance({orders,ledger,approvals,summaries,allocations,periods,settings,rpc,orderId,onOpen,isCoordinator}:{orders:Order[];ledger:Ledger[];approvals:Approval[];summaries:Summary[];allocations:Allocation[];periods:Period[];settings:Settings;rpc:Rpc;orderId:number;onOpen:(id:number)=>void;isCoordinator:boolean}){
 const [kind,setKind]=useState<Ledger['kind']>('payment'),[requestId,setRequestId]=useState(()=>crypto.randomUUID()),[from,setFrom]=useState(''),[to,setTo]=useState(''),[filter,setFilter]=useState('')
 const selected=ledger.filter(l=>(!from||l.paid_on>=from)&&(!to||l.paid_on<=to))
 const incoming=selected.filter(l=>['payment','income'].includes(l.kind)).reduce((s,l)=>s+l.amount,0),outgoing=selected.filter(l=>!['payment','income'].includes(l.kind)).reduce((s,l)=>s+l.amount,0)
 const unspent=approvals.filter(a=>!a.ledger_id)
 const benefit=summaries.reduce((s,o)=>s+o.team_benefit,0)
 const allocated=allocations.reduce((s,a)=>s+a.amount,0),transferred=ledger.filter(l=>l.kind==='fund_transfer').reduce((s,l)=>s+l.amount,0)
 const query=filter.trim().toLowerCase()
 const filteredSummaries=summaries.filter(o=>!query||o.internal_code.toLowerCase().includes(query)||o.phone.includes(query)||o.recipient.toLowerCase().includes(query))
 return <div className="stack">
  <div className="filter-row">
   <label>Từ ngày<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
   <label>Đến ngày<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
  </div>
  <div className="stats-grid">
   <section className="kpi-ok"><small>THỰC THU</small><strong>{money(incoming)}</strong></section>
   <section className="kpi-danger"><small>THỰC CHI</small><strong>{money(outgoing)}</strong></section>
   <section className="kpi-dark"><small>THU TRỪ CHI</small><strong>{money(incoming-outgoing)}</strong><span>Chưa gồm số dư đầu kỳ</span></section>
   <section className="kpi-gold"><small>QUYỀN LỢI TEAM</small><strong>{money(benefit)}</strong><span>Theo đơn đã nhận hiện tại, toàn bộ thời gian</span></section>
  </div>
  <div className="detail-grid">
   <section className="card">
    <div className="card-title">Ghi giao dịch đã xác minh</div>
    <label>Loại giao dịch<select value={kind} onChange={e=>setKind(e.target.value as Ledger['kind'])}>{Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    <MoneyEntryForm key={kind+':'+requestId+':'+orderId} kind={kind} requestId={requestId} orderId={orderId} orders={orders} unspent={unspent} rpc={rpc} onRecorded={()=>setRequestId(crypto.randomUUID())}/>
   </section>
   <section className="card">
    <div className="card-title">Quỹ Mentoring<span className="meta-tag tone-info">{settings.fund_rate===null?'Chưa duyệt tỷ lệ':`${settings.fund_rate}% quỹ`}</span></div>
    <div className="mini-stats">
     <div><small>Dành cho quỹ</small><strong>{money(allocated)}</strong></div>
     <div><small>Đã chuyển</small><strong>{money(transferred)}</strong></div>
     <div><small>Còn cần chuyển</small><strong>{money(allocated-transferred)}</strong></div>
    </div>
    <p>Tỷ lệ đã duyệt: {settings.fund_rate===null?'Chưa thống nhất':settings.fund_rate+'%'}</p>
    {settings.fund_rate!==null&&<p>Tạm tính từ quyền lợi team: {money(Math.round(benefit*settings.fund_rate/100))}</p>}
    {isCoordinator&&<TaskForm onSave={v=>rpc('allocate_fund',{period:v.period,amount:Number(v.amount),reason:v.reason})} label="Ghi khoản dành cho quỹ"><Input label="Kỳ / quyết định" name="period" required/><Input label="Số tiền được duyệt" name="amount" type="number" min="0" required/><Input label="Căn cứ duyệt" name="reason" required/></TaskForm>}
    {allocations.map(a=><p key={a.id}>{a.period} · {money(a.amount)} · {a.reason}</p>)}
    <p>Khi chuyển tiền thật, ghi một giao dịch “Chuyển quỹ” trong sổ thu chi.</p>
   </section>
  </div>
  <section className="card">
   <div className="card-title">Đối soát theo đơn<span className="result-count">{filteredSummaries.length} đơn</span></div>
   <label>Tìm mã hoặc SĐT<input value={filter} onChange={e=>setFilter(e.target.value)}/></label>
   {filteredSummaries.length===0
    ?<div className="empty-state"><strong>Chưa có đơn đối soát phù hợp</strong><p>Thử xóa bộ lọc tìm kiếm hoặc chờ phát sinh đơn mới.</p></div>
    :<div className="table-wrap"><table><thead><tr><th>Đơn</th><th>Cần thu</th><th>Đã thu</th><th>Thiếu / dư</th><th>Đã hoàn tiền</th><th>Cước mọi lần giao</th><th>Lệch cước</th><th>Quyền lợi team</th></tr></thead><tbody>{filteredSummaries.map(o=><tr key={o.id}><td><button className="text-button" onClick={()=>onOpen(o.id)}>{o.internal_code} · {o.recipient}</button></td><td>{money(o.total)}</td><td>{money(o.paid)}</td><td className={o.outstanding>0?'tone-danger form-error':o.outstanding<0?'tone-ok':''}>{o.outstanding<0?'Dư ':o.outstanding>0?'Thiếu ':''}{money(Math.abs(o.outstanding))}</td><td>{money(o.refunded)}</td><td>{money(o.total_freight)}</td><td>{money(o.total_freight-o.shipping_fee)}</td><td>{money(o.team_benefit)}</td></tr>)}</tbody></table></div>}
  </section>
  <section className="card">
   <div className="card-title">Sổ thu chi<span className="result-count">{selected.length} giao dịch</span></div>
   <p>Khoản thu được tính trực tiếp từ giao dịch đã ghi. Cước trên đơn và chi phí mua vật tư không tự coi là tiền đã chi.</p>
   {selected.length===0
    ?<div className="empty-state"><strong>Chưa có giao dịch trong khoảng đã chọn</strong><p>Điều chỉnh bộ lọc ngày ở trên hoặc ghi nhận giao dịch mới.</p></div>
    :<div className="table-wrap"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Đơn</th><th>Mã giao dịch</th><th>Nội dung</th><th>Số tiền</th><th>Chứng từ</th></tr></thead><tbody>{selected.map(l=><tr key={l.id}><td>{l.paid_on}</td><td><span className={`meta-tag ${['payment','income'].includes(l.kind)?'tone-ok':'tone-warn'}`}>{labels[l.kind]}</span></td><td>{orders.find(o=>o.id===l.order_id)?.internal_code||'—'}</td><td>{l.account} · {l.transaction_code}</td><td>{l.description}</td><td>{money(l.amount)}</td><td>{l.evidence&&/^https?:\/\//.test(l.evidence)?<a href={l.evidence} target="_blank" rel="noreferrer">Mở chứng từ</a>:'—'}</td></tr>)}</tbody></table></div>}
  </section>
  <section className="card">
   <div className="card-title">Chốt kỳ đối soát<span className="result-count">{periods.length} kỳ</span></div>
   <p>Chỉ chốt sau khi so ngân hàng, số liệu kho và các đơn còn vướng. Bản chốt giữ số liệu tại thời điểm xác nhận; giao dịch bổ sung thể hiện ở số liệu hiện tại.</p>
   <TaskForm onSave={v=>rpc('close_period',{start_day:v.starts_on,end_day:v.ends_on,note:v.note})} label="Lưu bản đối soát"><Input label="Từ ngày" name="starts_on" type="date" required/><Input label="Đến ngày" name="ends_on" type="date" required/><Input label="Ghi chú đối chiếu / chênh lệch đã xác minh" name="note" required/><label className="check"><input type="checkbox" required/>Đã đối chiếu ngân hàng và kiểm tra các khoản chênh lệch</label></TaskForm>
   {periods.length===0
    ?<div className="empty-state"><strong>Chưa có bản chốt kỳ nào</strong><p>Hoàn tất biểu mẫu trên để lưu bản chụp đối soát định kỳ.</p></div>
    :periods.map(p=><details key={p.id}><summary>{p.starts_on} → {p.ends_on} · {p.note}</summary><p>{p.snapshot.ledger.length} giao dịch, {p.snapshot.orders.length} đơn tại lúc chốt.</p><button onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`doi-soat-${p.starts_on}-${p.ends_on}.json`;a.click();URL.revokeObjectURL(url)}}>Tải bản chốt</button></details>)}
  </section>
 </div>
}
function MoneyEntryForm({kind,requestId,orderId,orders,unspent,rpc,onRecorded}:{kind:Ledger['kind'];requestId:string;orderId:number;orders:Order[];unspent:Approval[];rpc:Rpc;onRecorded:()=>void}){
 const [selectedOrderId,setSelectedOrderId]=useState(orderId?String(orderId):'')
 const [approvalId,setApprovalId]=useState('')
 const [amount,setAmount]=useState('')
 return <TaskForm onSave={async v=>{await rpc('record_money',{entry:{...v,kind,request_id:requestId,amount:Number(v.amount),order_id:v.order_id||null}});onRecorded()}} label="Ghi nhận thực thu / chi">
  <label>Đơn liên quan<select name="order_id" value={selectedOrderId} onChange={e=>setSelectedOrderId(e.target.value)} required={kind==='payment'||kind==='refund'}><option value="">Không gắn đơn</option>{orders.map(o=><option key={o.id} value={o.id}>{o.internal_code} · {o.recipient} · {money(o.total)}</option>)}</select></label>
  {kind==='refund'&&<label>Khoản hoàn đã duyệt<select name="approval_id" value={approvalId} onChange={e=>{const val=e.target.value;setApprovalId(val);const chosen=unspent.find(a=>String(a.id)===val);if(chosen){setSelectedOrderId(String(chosen.order_id));setAmount(String(chosen.amount))}else{setAmount('')}}} required><option value="">Chọn khoản hoàn</option>{unspent.map(a=><option key={a.id} value={a.id}>#{a.id} · {orders.find(o=>o.id===a.order_id)?.internal_code} · {money(a.amount)}</option>)}</select></label>}
  <label>Số tiền thực tế (đồng)<input name="amount" type="number" min="1" value={amount} onChange={e=>setAmount(e.target.value)} required/></label>
  <Input label="Ngày ngân hàng ghi nhận" name="paid_on" type="date" value={today()} required/>
  <Input label="Tên tài khoản / quỹ tiền" name="account" required/>
  <Input label="Mã giao dịch ngân hàng" name="transaction_code" required/>
  <Input label="Nội dung" name="description" required/>
  <Input label="Liên kết minh chứng riêng tư (nếu có)" name="evidence" type="url"/>
  <label className="check"><input type="checkbox" required/>Đã đối chiếu tiền thực vào/ra; giao dịch chưa ghi lần khác</label>
 </TaskForm>
}
