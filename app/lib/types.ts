export type Member={id:string;name:string;coordinator:boolean;cashier:boolean;stockkeeper:boolean;route:string|null}
export type Order={id:number;internal_code:string;recipient:string;phone:string;qty:number;mode:'pickup'|'local'|'carrier';address:string;stage:string;owner_id:string|null;claimant:string|null;total:number;unit_price:number;shipping_fee:number;team_rate:number;payment_status:string;carrier:string|null;tracking:string|null;freight:number|null;photo:string|null;photo_checked:boolean;received:string|null;created_at:string;note:string;appointment:string|null;version:number;stock_out:boolean;returned_saleable:number;returned_damaged:number;delivery_method:string|null}
export type Ledger={id:number;request_id:string;order_id:number|null;kind:'payment'|'income'|'expense'|'refund'|'fund_transfer';amount:number;account:string;transaction_code:string;paid_on:string;description:string;evidence:string|null;actor:string;at:string}
export type Incident={id:number;order_id:number;reason:string;handler:string;due:string;status:string;outcome:string|null;notes:string}
export type Shipment={id:number;order_id:number;carrier:string;tracking:string|null;freight:number;handed_at:string|null;received_on:string|null;outcome:string|null}
export type Movement={id:number;item:string;delta:number;reason:string;order_id:number|null;at:string}
export type Approval={id:number;order_id:number;amount:number;reason:string;ledger_id:number|null}
export type Allocation={id:number;period:string;amount:number;reason:string}
export type Period={id:number;starts_on:string;ends_on:string;note:string;at:string;snapshot:{ledger:Ledger[];orders:Order[]}}
export type Settings={unit_price:number;shipping_fee:number;team_rate:number;fund_rate:number|null}
export type Summary=Order&{paid:number;refunded:number;outstanding:number;eligible_qty:number;book_revenue:number;team_benefit:number;total_freight:number}
export const money=(value:number)=>value.toLocaleString('vi-VN')+'đ'
export const date=(value:string|null)=>value?new Date(value).toLocaleString('vi-VN'):'—'
export function toLocalDateTimeInput(value:string|null):string{
 if(!value?.trim())return ''
 const d=new Date(value)
 if(Number.isNaN(d.getTime()))return ''
 const pad=(n:number)=>String(n).padStart(2,'0')
 return `${String(d.getFullYear()).padStart(4,'0')}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
export type Tone='warn'|'info'|'ok'|'danger'|'muted'
export function stageTone(stage:string):Tone{
 if(stage==='Chờ tiền'||stage==='Chờ phân công'||stage==='Tra hãng trước khi đặt'||stage==='Cần kiểm tra'||stage==='Khách sửa phản hồi — cần kiểm tra')return 'warn'
 if(stage==='Chờ xử lý'||stage==='Chờ ảnh'||stage==='Chờ bàn giao'||stage==='Hẹn nhận'||stage==='Đang giao')return 'info'
 if(stage==='Hoàn thành'||stage==='Đã hoàn tất'||stage==='Đã tạo đơn'||stage==='Đã nhận đủ tiền'||stage==='Đã giải quyết')return 'ok'
 if(stage==='Đang hoàn'||stage==='Đã hoàn'||stage==='Thiếu tiền'||stage==='Tiền dư')return 'danger'
 return 'muted'
}
export function nextTask(o:Order){
 if(o.stage==='Hoàn thành')return !o.received?'Bổ sung ngày nhận':o.mode!=='pickup'&&(!o.photo||o.freight===null)?'Bổ sung hồ sơ':'Đã hoàn tất'
 if(o.stage==='Đã hoàn')return o.payment_status==='Đã hoàn tiền'?'Đã hoàn tất':'Đối soát tiền sau hoàn'
 return o.stage
}
export type Rpc=(name:string,args:Record<string,unknown>)=>Promise<unknown>
