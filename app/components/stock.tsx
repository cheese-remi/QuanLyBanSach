'use client'
import {useState} from 'react'
import {TaskForm,Input} from './task-form'
import {date,type Movement,type Rpc} from '../lib/types'
export function Stock({inventory,movements,canWrite,rpc}:{inventory:{item:string;amount:number}[];movements:Movement[];canWrite:boolean;rpc:Rpc}){
 const [adjustId,setAdjustId]=useState(()=>crypto.randomUUID()),[supplyId,setSupplyId]=useState(()=>crypto.randomUUID())
 const inventoryCardClass=(item:string,amount:number)=>item==='Sách'
  ?'inventory-item inventory-item-primary'
  :item==='Sách hỏng'&&amount>0
   ?'inventory-item inventory-item-warn'
   :'inventory-item'
 return <div className="stock-layout">
  <section className="card stock-overview">
   <div className="card-title">Tồn kho bán được và vật tư<span className="result-count">{inventory.length} mục</span></div>
   <div className="inventory-grid">
    {inventory.map(i=><div key={i.item} className={inventoryCardClass(i.item,i.amount)}><small>{i.item}</small><strong>{i.amount}</strong></div>)}
   </div>
  </section>
  {canWrite&&<>
   <section className="card">
    <div className="card-title">Tồn đầu / nhập sách / điều chỉnh</div>
    <p>Đơn bán tự xuất khi bàn giao. Hàng hoàn nhập tại Sự cố, không ghi thêm ở đây.</p>
    <TaskForm key={adjustId} onSave={async v=>{await rpc('record_stock',{request_id:adjustId,operation:'adjust',entry:{product:v.product,quantity:Number(v.quantity),explanation:v.explanation}});setAdjustId(crypto.randomUUID())}}>
     <label>Mặt hàng<select name="product">{inventory.map(i=><option key={i.item}>{i.item}</option>)}</select></label>
     <Input label="Số lượng (âm để xuất điều chỉnh)" name="quantity" type="number" required/>
     <Input label="Lý do / mã phiếu" name="explanation" required/>
    </TaskForm>
   </section>
   <section className="card">
    <div className="card-title">Mua hoặc dùng vật tư</div>
    <TaskForm key={supplyId} onSave={async v=>{await rpc('record_stock',{request_id:supplyId,operation:'supply',entry:{...v,received:Number(v.received),used:Number(v.used),cost:Number(v.cost)}});setSupplyId(crypto.randomUUID())}}>
     <label>Vật tư<select name="item"><option>Hộp carton</option><option>Giấy chèn</option><option>Băng keo</option></select></label>
     <Input label="Đơn vị (hộp, cuộn…)" name="unit" required/>
     <Input label="Số mua / nhập" name="received" type="number" min="0" value="0"/>
     <Input label="Số đã dùng" name="used" type="number" min="0" value="0"/>
     <Input label="Chi phí mua tham khảo (không tự ghi chi)" name="cost" type="number" min="0" value="0"/>
     <Input label="Ghi chú / mã phiếu" name="note" required/>
    </TaskForm>
   </section>
  </>}
  <section className="card stock-overview">
   <div className="card-title">Lịch sử biến động<span className="result-count">{movements.length} lượt</span></div>
   {movements.length===0
    ?<div className="empty-state"><strong>Chưa có biến động kho</strong><p>Các lần nhập, xuất điều chỉnh hoặc hoàn hàng sẽ hiển thị tại đây.</p></div>
    :movements.map(m=><div className="movement-row" key={m.id}><span><strong>{m.item} · {m.reason}</strong><small>{date(m.at)} {m.order_id?`· Đơn #${m.order_id}`:''}</small></span><b className={m.delta<0?'negative':''}>{m.delta>0?'+':''}{m.delta}</b></div>)}
  </section>
 </div>
}
