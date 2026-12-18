import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {authorizedForm} from '../app/lib/form-auth.ts'
import {validFormPayload} from '../app/lib/form-payload.ts'
import {nextTask,stageTone,toLocalDateTimeInput,type Order} from '../app/lib/types.ts'
const payload=()=>({schemaVersion:1,formId:'form1',responseId:'response1',submittedAt:'2026-12-18T00:00:00Z',answers:[{itemId:'123',title:'Tên',type:'TEXT',value:'An'}],catalog:[{itemId:'456',title:'Cách nhận',type:'MULTIPLE_CHOICE',choices:['Đến lấy','Giao tận nơi']}]})
test('accepts stable question IDs, array file IDs and renamed titles',()=>{assert.equal(validFormPayload(payload()),true);assert.equal(validFormPayload({...payload(),answers:[{itemId:'123',title:'Tên mới',type:'FILE_UPLOAD',value:['private-id']}]}),true)})
test('rejects malformed payloads before storing or mapping',()=>{for(const invalid of [null,[],{...payload(),formId:''},{...payload(),schemaVersion:2},{...payload(),submittedAt:'yesterday'},{...payload(),answers:[null]},{...payload(),answers:[{itemId:'1',title:'x',type:'TEXT',value:{bad:true}}]},{...payload(),catalog:[{itemId:'1',title:'x',type:'LIST',choices:'bad'}]},{...payload(),answers:Array(301).fill(payload().answers[0])}])assert.equal(validFormPayload(invalid),false)})
function scriptFixture(count:number){const properties:Record<string,string>={START_AT:'2026-12-18T00:00:00Z'};const responses=Array.from({length:count},(_,i)=>({getTimestamp:()=>new Date('2026-12-18T01:00:00Z'),getId:()=>String(i).padStart(3,'0')}));const sent:string[]=[];const context:Record<string,unknown>={console,Date,JSON,PropertiesService:{getScriptProperties:()=>({getProperty:(k:string)=>properties[k],setProperty:(k:string,v:string)=>{properties[k]=v}})},FormApp:{getActiveForm:()=>({getResponses:()=>responses})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})}};runInNewContext(readFileSync('examples/form.gs','utf8'),context);context.syncCatalog=()=>{};context.sendResponse=(r:typeof responses[number])=>{sent.push(r.getId())};return {context,properties,sent}}
test('periodic sweep handles more than one batch with identical timestamps',()=>{const {context,sent}=scriptFixture(60);for(let i=0;i<3;i++)(context.reconcile as ()=>void)();assert.equal(new Set(sent).size,60)})
test('failed sync retains the failed response cursor for retry',()=>{const {context,properties}=scriptFixture(3);context.sendResponse=()=>{throw Error('API offline')};assert.throws(()=>{(context.reconcile as ()=>void)()});assert.equal(properties.SWEEP_OFFSET,undefined)})

function withFormSecret(secret:string|undefined,fn:()=>void){
 const prev=process.env.FORM_SECRET
 if(secret===undefined)delete process.env.FORM_SECRET
 else process.env.FORM_SECRET=secret
 try{fn()}finally{if(prev===undefined)delete process.env.FORM_SECRET;else process.env.FORM_SECRET=prev}
}
const authReq=(authorization?:string)=>new Request('http://localhost/api/form',{method:'POST',headers:authorization===undefined?{}:{authorization}})

test('authorizedForm rejects missing secret, wrong secret, and length mismatches, and accepts valid bearer token',()=>{
 withFormSecret(undefined,()=>{
  assert.equal(authorizedForm(authReq('Bearer anything')),false)
  assert.equal(authorizedForm(authReq()),false)
 })
  withFormSecret('   ',()=>{
  assert.equal(authorizedForm(authReq('Bearer ')),false)
  assert.equal(authorizedForm(authReq('Bearer   ')),false)
 })
 withFormSecret('  secret-token-123\n',()=>{
  assert.equal(authorizedForm(authReq('Bearer secret-token-123')),true)
  assert.equal(authorizedForm(authReq('  Bearer secret-token-123  ')),true)
 })
 withFormSecret('secret-token-123',()=>{
  assert.equal(authorizedForm(authReq()),false)
  assert.equal(authorizedForm(authReq('secret-token-123')),false)
  assert.equal(authorizedForm(authReq('Bearer secret-token-999')),false)
  assert.equal(authorizedForm(authReq('Bearer short')),false)
  assert.equal(authorizedForm(authReq('Bearer secret-token-123-extra')),false)
  assert.equal(authorizedForm(authReq('Bearer secret-token-123')),true)
 })
})

const makeOrder=(overrides:Partial<Order>={}):Order=>({
 id:1,internal_code:'T-1',recipient:'Khách thử',phone:'0900000000',qty:1,mode:'carrier',address:'123 Đường thử',
 stage:'Chờ tiền',owner_id:null,claimant:null,total:185000,unit_price:170000,shipping_fee:15000,team_rate:30000,
 payment_status:'Chờ xác minh',carrier:null,tracking:null,freight:null,photo:null,photo_checked:false,received:null,
 created_at:'2026-12-18T00:00:00Z',note:'',appointment:null,version:1,stock_out:false,returned_saleable:0,
 returned_damaged:0,delivery_method:null,...overrides,
})

test('nextTask returns accurate next step across all order stages',()=>{
 for(const stage of ['Chờ tiền','Chờ phân công','Chờ xử lý','Tra hãng trước khi đặt','Chờ ảnh','Chờ bàn giao','Hẹn nhận','Đang giao','Đang hoàn']){
  assert.equal(nextTask(makeOrder({stage})),stage)
 }
 assert.equal(nextTask(makeOrder({stage:'Hoàn thành',mode:'pickup',received:null})),'Bổ sung ngày nhận')
 assert.equal(nextTask(makeOrder({stage:'Hoàn thành',mode:'carrier',received:null,photo:null,freight:null})),'Bổ sung ngày nhận')
 assert.equal(nextTask(makeOrder({stage:'Hoàn thành',mode:'pickup',received:'2026-12-18',photo:null,freight:null})),'Đã hoàn tất')
 assert.equal(nextTask(makeOrder({stage:'Hoàn thành',mode:'carrier',received:'2026-12-18',photo:null,freight:25000})),'Bổ sung hồ sơ')
 assert.equal(nextTask(makeOrder({stage:'Hoàn thành',mode:'local',received:'2026-12-18',photo:'1/p.png',freight:null})),'Bổ sung hồ sơ')
 assert.equal(nextTask(makeOrder({stage:'Hoàn thành',mode:'carrier',received:'2026-12-18',photo:'1/p.png',freight:25000})),'Đã hoàn tất')
 assert.equal(nextTask(makeOrder({stage:'Hoàn thành',mode:'local',received:'2026-12-18',photo:'1/p.png',freight:0})),'Đã hoàn tất')
 assert.equal(nextTask(makeOrder({stage:'Đã hoàn',payment_status:'Đã nhận đủ tiền'})),'Đối soát tiền sau hoàn')
 assert.equal(nextTask(makeOrder({stage:'Đã hoàn',payment_status:'Hoàn một phần'})),'Đối soát tiền sau hoàn')
 assert.equal(nextTask(makeOrder({stage:'Đã hoàn',payment_status:'Đã hoàn tiền'})),'Đã hoàn tất')
})

test('toLocalDateTimeInput formats valid ISO timestamps in local time and rejects empty or invalid values',()=>{
 assert.equal(toLocalDateTimeInput(null),'')
 assert.equal(toLocalDateTimeInput(''),'')
 assert.equal(toLocalDateTimeInput('   '),'')
 assert.equal(toLocalDateTimeInput('invalid'),'')
 assert.equal(toLocalDateTimeInput('2026-99-99T00:00:00Z'),'')
 for(const iso of ['2026-12-18T08:30:00Z','2026-01-02T00:04:00+07:00']){
  const actual=toLocalDateTimeInput(iso)
  const d=new Date(iso)
  const pad=(n:number)=>String(n).padStart(2,'0')
  const expected=`${String(d.getFullYear()).padStart(4,'0')}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  assert.match(actual,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  assert.equal(actual,expected)
 }
})

test('stageTone maps every stage and status into warn, info, ok, danger, or muted',()=>{
 for(const s of ['Chờ tiền','Chờ phân công','Tra hãng trước khi đặt','Cần kiểm tra','Khách sửa phản hồi — cần kiểm tra']){
  assert.equal(stageTone(s),'warn')
 }
 for(const s of ['Chờ xử lý','Chờ ảnh','Chờ bàn giao','Hẹn nhận','Đang giao']){
  assert.equal(stageTone(s),'info')
 }
 for(const s of ['Hoàn thành','Đã hoàn tất','Đã tạo đơn','Đã nhận đủ tiền','Đã giải quyết']){
  assert.equal(stageTone(s),'ok')
 }
 for(const s of ['Đang hoàn','Đã hoàn','Thiếu tiền','Tiền dư']){
  assert.equal(stageTone(s),'danger')
 }
 for(const s of ['','Mới','Đang xử lý','Trạng thái khác']){
  assert.equal(stageTone(s),'muted')
 }
})
