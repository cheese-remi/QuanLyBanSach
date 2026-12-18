'use client'
import {useCallback,useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {TaskForm,Input} from './task-form'
import type {Settings as SettingsType,Member,Rpc} from '../lib/types'
const auditLabels:Record<string,string>={
 members:'Cập nhật thành viên',
 workspace_settings:'Cập nhật giá / tỷ lệ',
 ledger:'Ghi giao dịch',
 refund_approvals:'Duyệt / ghi hoàn tiền',
 fund_allocations:'Duyệt khoản dành cho quỹ',
}
function memberBadges(m:Member){
 const badges:{label:string;className:string}[]=[]
 if(m.coordinator)badges.push({label:'Điều phối',className:'role-badge role-badge-accent'})
 if(m.cashier)badges.push({label:'Tài chính',className:'role-badge tone-info'})
 if(m.stockkeeper)badges.push({label:'Kho',className:'role-badge tone-ok'})
 if(m.route)badges.push({label:m.route==='local'?'Nội thành':m.route==='carrier'?'Ngoại thành / liên tỉnh':m.route,className:'role-badge tone-muted'})
 if(badges.length===0)badges.push({label:'Xử lý đơn được giao',className:'role-badge tone-muted'})
 return badges
}
export function SettingsPanel({settings,members,rpc,db}:{settings:SettingsType;members:Member[];rpc:Rpc;db:SupabaseClient}){
 const [audit,setAudit]=useState<{id:number;entity:string;actor:string;at:string}[]>([])
 const loadAudit=useCallback(async()=>{const r=await db.from('workspace_audit').select('id,entity,actor,at').order('id',{ascending:false}).limit(30);if(!r.error)setAudit(r.data||[])},[db])
 useEffect(()=>{const timer=setTimeout(()=>void loadAudit(),0);return()=>clearTimeout(timer)},[loadAudit])
 const save:Rpc=async(name,args)=>{const result=await rpc(name,args);await loadAudit();return result}
 return <div className="detail-grid">
  <section className="card">
   <div className="card-title">Giá và quyền lợi</div>
   <p>Giá mới chỉ áp dụng cho đơn tạo sau khi lưu. Đơn cũ giữ giá đã chốt.</p>
   <TaskForm key={`${settings.unit_price}:${settings.shipping_fee}:${settings.team_rate}:${settings.fund_rate??''}`} onSave={v=>save('update_settings',{values_json:v})}>
    <Input label="Giá mỗi quyển" name="unit_price" type="number" min="1" value={settings.unit_price} required/>
    <Input label="Phí giao mỗi đơn" name="shipping_fee" type="number" min="0" value={settings.shipping_fee} required/>
    <Input label="Quyền lợi team mỗi quyển đủ điều kiện" name="team_rate" type="number" min="0" value={settings.team_rate} required/>
    <Input label="Tỷ lệ trích quỹ (%) — để trống khi chưa duyệt" name="fund_rate" type="number" min="0" value={settings.fund_rate??''}/>
   </TaskForm>
  </section>
  <section className="card">
   <div className="card-title">Thành viên và quyền<span className="result-count">{members.length} thành viên</span></div>
   {members.map(m=><details key={m.id}>
    <summary>
     <strong>{m.name}</strong>{' '}
     {memberBadges(m).map(b=><span key={b.label} className={b.className}>{b.label}</span>)}
    </summary>
    <TaskForm key={`${m.id}:${m.coordinator}:${m.cashier}:${m.stockkeeper}:${m.route||''}`} onSave={v=>save('update_member',{member_id:m.id,rights:{coordinator:v.coordinator==='true',cashier:v.cashier==='true',stockkeeper:v.stockkeeper==='true',route:v.route}})}>
     <label className="check"><input type="checkbox" name="coordinator" value="true" defaultChecked={m.coordinator}/>Điều phối</label>
     <label className="check"><input type="checkbox" name="cashier" value="true" defaultChecked={m.cashier}/>Tài chính</label>
     <label className="check"><input type="checkbox" name="stockkeeper" value="true" defaultChecked={m.stockkeeper}/>Kho</label>
     <label>Tuyến mặc định<select name="route" defaultValue={m.route||''}><option value="">Chưa chọn</option><option value="local">Nội thành</option><option value="carrier">Ngoại thành / liên tỉnh</option></select></label>
    </TaskForm>
   </details>)}
   <p>Tài khoản mới được mời qua Supabase Auth; quyền được người quản trị cấp trước khi sử dụng.</p>
  </section>
  <section className="card">
   <div className="card-title">Nhật ký quản trị gần đây<span className="result-count">{audit.length} mục</span></div>
   {audit.length===0
    ?<div className="empty-state"><strong>Chưa có nhật ký quản trị</strong><p>Các thay đổi về giá, phân quyền và giao dịch sẽ hiển thị tại đây.</p></div>
    :<div className="timeline">{audit.map(a=><div key={a.id} className="timeline-item"><i aria-hidden="true"/><div><strong>{auditLabels[a.entity]||'Cập nhật vận hành'}</strong> · <span>{members.find(m=>m.id===a.actor)?.name||'Hệ thống'}</span> · <small>{new Date(a.at).toLocaleString('vi-VN')}</small></div></div>)}</div>}
  </section>
 </div>
}
