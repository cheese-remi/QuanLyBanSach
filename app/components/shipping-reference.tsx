'use client'
import {useCallback,useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {readAll} from '../lib/data'
import {today,type Rpc} from '../lib/types'
import {Input,TaskForm} from './task-form'
type Reference={id:number;reference_kind:string;carrier:string;destination:string;area:string;weight_grams:number|null;price_text:string;eta:string;checked_on:string;source_url:string;notes:string}
export function ShippingReference({db,rpc,canWrite}:{db:SupabaseClient;rpc:Rpc;canWrite:boolean}){
 const [rows,setRows]=useState<Reference[]>([]),[error,setError]=useState(''),[query,setQuery]=useState(''),[kind,setKind]=useState('rate')
 const load=useCallback(async()=>{try{setRows(await readAll<Reference>(db,'shipping_references'));setError('')}catch(e){setError((e as Error).message)}},[db])
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer)},[load])
 const normalizedQuery=query.trim().toLowerCase()
 const filtered=rows.filter(r=>r.reference_kind===kind&&(!normalizedQuery||[r.carrier,r.destination,r.area].join(' ').toLowerCase().includes(normalizedQuery)))
 return <div className="stack">
  <section className="card">
   <div className="card-title">Cước và chính sách tham khảo<span className="result-count">{filtered.length} mục</span></div>
   <p>Dữ liệu ban đầu lấy từ file team cung cấp, kiểm tra ngày 16–17/12/2026. Các cước nhập từ file áp dụng cho kiện mẫu <strong>4 kg, 22 × 15 × 2 cm</strong>. Kiện khác khối lượng hoặc kích thước cần tra giá mới trên ứng dụng hãng. Cước thật được lưu ở từng lần giao.</p>
   <div className="filter-row">
    <input aria-label="Tìm tuyến và hãng" placeholder="Tỉnh, hãng hoặc khu vực" value={query} onChange={e=>setQuery(e.target.value)}/>
    <select aria-label="Loại tham khảo" value={kind} onChange={e=>setKind(e.target.value)}>
     <option value="rate">Cước tham khảo</option>
     <option value="return_policy">Chính sách hoàn trả</option>
    </select>
   </div>
   {error&&<p role="alert" className="form-error">{error}</p>}
   {filtered.length===0
    ?<div className="empty-state"><strong>Không có dữ liệu tham khảo phù hợp</strong><p>Thử đổi từ khóa tìm kiếm hoặc chọn loại tham khảo khác.</p></div>
    :<div className="table-wrap"><table><thead><tr><th>Hãng</th><th>Tuyến</th><th>Khối lượng</th><th>Cước / phí</th><th>Thời gian</th><th>Kiểm tra</th><th>Nguồn / điều kiện</th></tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td>{r.carrier}</td><td>{r.destination}<br/>{r.area}</td><td>{r.weight_grams?r.weight_grams+' g':'—'}</td><td className="wrap-cell">{r.price_text}</td><td className="wrap-cell">{r.eta}</td><td>{r.checked_on}</td><td className="wrap-cell"><details><summary>Điều kiện áp dụng</summary><p>{r.notes}</p><a href={r.source_url} target="_blank" rel="noreferrer">Nguồn tham khảo</a></details></td></tr>)}</tbody></table></div>}
  </section>
  {canWrite&&<section className="card">
   <div className="card-title">Thêm lần khảo sát</div>
   <TaskForm onSave={async v=>{await rpc('add_shipping_reference',{entry:v});await load()}}>
    <label>Loại<select name="reference_kind"><option value="rate">Cước</option><option value="return_policy">Chính sách hoàn</option></select></label>
    <Input label="Hãng / kênh đặt" name="carrier" required/>
    <Input label="Tuyến / tỉnh thành" name="destination" required/>
    <Input label="Khu vực / địa điểm đại diện" name="area"/>
    <Input label="Cân thực của kiện mẫu (g)" name="weight_grams" type="number" min="1"/>
    <Input label="Cước hoặc quy định phí" name="price_text" required/>
    <Input label="Thời gian dự kiến" name="eta"/>
    <Input label="Ngày kiểm tra" name="checked_on" type="date" value={today()} required/>
    <Input label="URL nguồn" name="source_url" type="url" required/>
    <Input label="Kích thước kiện, điều kiện áp dụng, phụ phí" name="notes" required/>
   </TaskForm>
  </section>}
 </div>
}
