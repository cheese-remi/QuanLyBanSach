import {test,expect,type Page} from '@playwright/test'
const uid='11111111-1111-4111-8111-111111111111'
const pngBuffer=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')

type MockOrder={
 id:number;internal_code:string;recipient:string;phone:string;qty:number;mode:'pickup'|'local'|'carrier';address:string;
 stage:string;owner_id:string|null;claimant:string|null;total:number;unit_price:number;shipping_fee:number;team_rate:number;
 payment_status:string;carrier:string|null;tracking:string|null;freight:number|null;photo:string|null;photo_checked:boolean;
 received:string|null;created_at:string;note:string;appointment:string|null;version:number;stock_out:boolean;
 returned_saleable:number;returned_damaged:number;delivery_method:string|null
}

const baseOrder=(overrides:Partial<MockOrder>={}):MockOrder=>({
 id:1,internal_code:'T-1',recipient:'Khách thử',phone:'0900000000',qty:2,mode:'pickup',address:'',stage:'Chờ tiền',
 owner_id:null,claimant:null,total:340000,unit_price:170000,shipping_fee:0,team_rate:30000,payment_status:'Chờ xác minh',
 carrier:null,tracking:null,freight:null,photo:null,photo_checked:false,received:null,created_at:'2026-12-18T00:00:00Z',
 note:'',appointment:null,version:1,stock_out:false,returned_saleable:0,returned_damaged:0,delivery_method:null,...overrides,
})

type MockOptions={
 coordinator?:boolean
 cashier?:boolean
 orders?:MockOrder[]
 shipments?:Record<string,unknown>[]
 incidents?:Record<string,unknown>[]
 movements?:Record<string,unknown>[]
 ledger?:Record<string,unknown>[]
 order_summary?:Record<string,unknown>[]
 history?:Record<string,unknown>[]
 shipping_references?:Record<string,unknown>[]
 workspace_audit?:Record<string,unknown>[]
 refund_approvals?:Record<string,unknown>[]
 form_sources?:Record<string,unknown>[]
 form_submissions?:Record<string,unknown>[]
 form_response_revisions?:Record<string,unknown>[]
}

async function mockSupabase(page:Page,options:boolean|MockOptions=true){
 const opts:MockOptions=typeof options==='boolean'?{coordinator:options,cashier:options}:options
 const coordinator=opts.coordinator??true
 const cashier=opts.cashier??coordinator
 const members=[{id:uid,name:'Điều phối thử',coordinator,cashier,stockkeeper:coordinator,route:'local'}]
 const orders=opts.orders?[...opts.orders]:(coordinator?[baseOrder()]:[])
 const tables:Record<string,Record<string,unknown>[]>={
  members,
  orders:orders as unknown as Record<string,unknown>[],
  workspace_settings:[{id:true,unit_price:170000,shipping_fee:15000,team_rate:30000,fund_rate:null}],
  inventory:[{item:'Sách',amount:100},{item:'Sách hỏng',amount:0}],
  ledger:opts.ledger?[...opts.ledger]:[],
  incidents:opts.incidents?[...opts.incidents]:[],
  shipments:opts.shipments?[...opts.shipments]:[],
  movements:opts.movements?[...opts.movements]:[],
  refund_approvals:opts.refund_approvals?[...opts.refund_approvals]:[],
  fund_allocations:[],
  reconciliation_periods:[],
  order_summary:opts.order_summary?[...opts.order_summary]:[],
  form_sources:opts.form_sources?[...opts.form_sources]:[],
  form_submissions:opts.form_submissions?[...opts.form_submissions]:[],
  form_response_revisions:opts.form_response_revisions?[...opts.form_response_revisions]:[],
  history:opts.history?[...opts.history]:[],
  shipping_references:opts.shipping_references?[...opts.shipping_references]:[],
  workspace_audit:opts.workspace_audit?[...opts.workspace_audit]:[],
 }
 const rpcLog:{
  operate:{k:number;action:string;v:Record<string,unknown>}[]
  resolve_case:{case_id:number;result:string;saleable:number;damaged:number}[]
  intake_manual:Record<string,unknown>[]
  acknowledge_form_revision:number[]
  record_money:Record<string,unknown>[]
 }={operate:[],resolve_case:[],intake_manual:[],acknowledge_form_revision:[],record_money:[]}
 let nextOrderId=Math.max(10,...orders.map(o=>o.id))+1
 let nextIncidentId=Math.max(0,...tables.incidents.map(i=>Number(i.id||0)))+1
 let nextShipmentId=Math.max(0,...tables.shipments.map(s=>Number(s.id||0)))+1
 let nextLedgerId=1

 await page.route(url=>url.pathname.startsWith('/auth/v1/')||url.pathname.startsWith('/rest/v1/')||url.pathname.startsWith('/storage/v1/'),async route=>{
  const url=new URL(route.request().url())
  if(url.pathname.startsWith('/auth/v1/')){
   const jwt=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:uid,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.signature'
   await route.fulfill({json:{access_token:jwt,refresh_token:'test-refresh',token_type:'bearer',expires_in:3600,user:{id:uid,email:'test@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}}}})
   return
  }
  if(url.pathname.startsWith('/storage/v1/')){
   if(route.request().method()==='GET'){
    await route.fulfill({status:200,contentType:'image/png',body:pngBuffer})
    return
   }
   const signMarker='/storage/v1/object/sign/'
   if(url.pathname.includes(signMarker)){
    const tail=url.pathname.slice(url.pathname.indexOf(signMarker)+signMarker.length)
    await route.fulfill({json:{signedURL:`/object/sign/${tail}?token=test-token`}})
    return
   }
   if(route.request().method()==='DELETE'){
    await route.fulfill({json:[]})
    return
   }
   const objMarker='/storage/v1/object/'
   const key=url.pathname.slice(url.pathname.indexOf(objMarker)+objMarker.length)
   await route.fulfill({json:{Id:'mock-file-id',Key:key}})
   return
  }
  if(url.pathname.includes('/rpc/')){
   const name=url.pathname.split('/').at(-1)
   const body=(route.request().postDataJSON()||{}) as Record<string,unknown>
   if(name==='record_money'){
    const entry=body.entry as Record<string,unknown>
    rpcLog.record_money.push(entry)
    const id=nextLedgerId++
    tables.ledger.push({...entry,transaction_code:String(entry.transaction_code).toUpperCase(),id})
    const order=orders.find(o=>o.id===Number(entry.order_id))
    if(order){
     if(entry.kind==='payment'){
      order.payment_status='Đã nhận đủ tiền'
      if(order.stage==='Chờ tiền')order.stage='Chờ phân công'
      order.version++
     }else if(entry.kind==='refund'){
      const approval=tables.refund_approvals.find(a=>a.id===Number(entry.approval_id))
      if(approval)approval.ledger_id=id
      order.payment_status='Đã hoàn tiền'
      order.version++
     }
    }
    await route.fulfill({json:id})
    return
   }
   if(name==='operate'){
    const k=Number(body.k),action=String(body.action),v=(body.v||{}) as Record<string,unknown>
    rpcLog.operate.push({k,action,v})
    const order=orders.find(o=>o.id===k)
    if(order){
     if(action==='assign'){
      order.owner_id=String(v.owner||uid)
      order.claimant=null
      order.stage=order.mode==='pickup'?'Hẹn nhận':'Chờ xử lý'
     }else if(action==='edit'){
      if(v.recipient)order.recipient=String(v.recipient).trim()
      if(v.phone)order.phone=String(v.phone).replace(/[\s.()-]/g,'')
      if(v.address!==undefined)order.address=String(v.address)
      if(v.note!==undefined)order.note=String(v.note)
      order.appointment=v.appointment?String(v.appointment):null
     }else if(action==='claim'){
      const method=String(v.delivery_method||'carrier') as 'carrier'|'team'
      order.claimant=uid
      order.delivery_method=method
      if(method==='team'){
       const freight=Number(v.freight||0)
       order.stage='Chờ ảnh'
       order.carrier='Team tự giao'
       order.freight=freight
       tables.shipments.push({id:nextShipmentId++,order_id:order.id,carrier:'Team tự giao',tracking:null,freight,handed_at:null,received_on:null,outcome:null})
      }else{
       order.stage='Tra hãng trước khi đặt'
       order.carrier=null
       order.freight=null
      }
     }else if(action==='label'){
      const carrier=String(v.carrier||'').trim().toLowerCase()
      const tracking=String(v.tracking||'').trim().toUpperCase()
      const freight=Number(v.freight||0)
      order.carrier=carrier
      order.tracking=tracking
      order.freight=freight
      order.stage='Chờ ảnh'
      tables.shipments.push({id:nextShipmentId++,order_id:order.id,carrier,tracking,freight,handed_at:null,received_on:null,outcome:null})
     }else if(action==='photo'){
      order.photo=String(v.path||'')
      order.photo_checked=true
      order.stage='Chờ bàn giao'
     }else if(action==='hand'){
      const bookStock=tables.inventory.find(i=>i.item==='Sách')
      if(!order.stock_out&&bookStock)bookStock.amount=Number(bookStock.amount)-order.qty
      order.stock_out=true
      order.stage=order.mode==='pickup'?'Hoàn thành':'Đang giao'
      order.received=order.mode==='pickup'?'2026-12-18':null
      const latestShipment=tables.shipments.filter(s=>s.order_id===order.id).at(-1)
      if(latestShipment)latestShipment.handed_at='2026-12-18T08:00:00Z'
     }else if(action==='finish'){
      order.stage='Hoàn thành'
      order.received=String(v.received||'2026-12-18')
      const latestShipment=tables.shipments.filter(s=>s.order_id===order.id).at(-1)
      if(latestShipment){latestShipment.received_on=order.received;latestShipment.outcome='Đã nhận'}
     }else if(action==='issue'){
      tables.incidents.push({id:nextIncidentId++,order_id:order.id,reason:String(v.reason||''),handler:String(v.handler||uid),due:String(v.due||'2026-12-20'),status:'Mới',outcome:null,notes:''})
     }
     order.version++
    }
    await route.fulfill({json:null})
    return
   }
   if(name==='resolve_case'){
    const caseId=Number(body.case_id),result=String(body.result),saleable=Number(body.saleable||0),damaged=Number(body.damaged||0)
    rpcLog.resolve_case.push({case_id:caseId,result,saleable,damaged})
    const incident=tables.incidents.find(i=>i.id===caseId)
    const order=incident?orders.find(o=>o.id===incident.order_id):undefined
    if(incident&&order){
     if(result==='Giao lại'){
      const latestShipment=tables.shipments.filter(s=>s.order_id===order.id).at(-1)
      if(latestShipment)latestShipment.outcome='Đã yêu cầu hãng giao lại'
      incident.status='Đã giải quyết'
      incident.outcome='Giao lại'
      incident.notes='Đã xác nhận với hãng giao lại trên mã hiện có; tiếp tục theo dõi đến khi khách nhận'
     }else if(result==='Đang hoàn'){
      order.stage='Đang hoàn'
      order.version++
      incident.status='Đang xử lý'
      incident.notes='Đang chờ hàng về'
     }else if(result==='Hoàn hàng'){
      const good=tables.inventory.find(i=>i.item==='Sách')
      const bad=tables.inventory.find(i=>i.item==='Sách hỏng')
      if(good)good.amount=Number(good.amount)+saleable
      if(bad)bad.amount=Number(bad.amount)+damaged
      order.stage='Đã hoàn'
      order.returned_saleable=saleable
      order.returned_damaged=damaged
      order.version++
      incident.status='Đã giải quyết'
      incident.outcome='Hoàn hàng'
     }else if(result==='Đã xử lý'){
      incident.status='Đã giải quyết'
      incident.outcome='Đã xử lý'
     }
    }
    await route.fulfill({json:null})
    return
   }
   if(name==='intake_manual'){
    rpcLog.intake_manual.push(body)
    const id=nextOrderId++
    const mode=(body.mode||'pickup') as 'pickup'|'local'|'carrier'
    const qty=Number(body.qty||1)
    const shippingFee=mode==='pickup'?0:15000
    orders.push(baseOrder({
     id,internal_code:`T-${id}`,recipient:String(body.recipient||''),phone:String(body.phone||'').replace(/[\s.()-]/g,''),
     qty,mode,address:String(body.address||''),shipping_fee:shippingFee,total:qty*170000+shippingFee,
    }))
    await route.fulfill({json:id})
    return
   }
   if(name==='acknowledge_form_revision'){
    const sid=Number(body.submission_id)
    rpcLog.acknowledge_form_revision.push(sid)
    const sub=tables.form_submissions.find(s=>s.id===sid)
    if(sub)sub.status='Đã tạo đơn'
    await route.fulfill({json:null})
    return
   }
   await route.fulfill({json:[]})
   return
  }
  const table=url.pathname.split('/').at(-1)||''
  let rows=tables[table]||[]
  if(table==='orders'&&!coordinator&&!cashier)rows=rows.filter(o=>o.owner_id===uid)
  if(table==='form_response_revisions'){
   const subFilter=url.searchParams.get('submission_id')||''
   const match=subFilter.match(/^in\.\((.*)\)$/)
   if(match){
    const ids=new Set(match[1].split(',').filter(Boolean).map(Number))
    rows=rows.filter(r=>ids.has(Number(r.submission_id))).sort((a,b)=>Number(b.id)-Number(a.id))
   }
  }
  if(table==='history'){
   const orderFilter=url.searchParams.get('order_id')||''
   const match=orderFilter.match(/^eq\.(\d+)$/)
   if(match)rows=rows.filter(r=>Number(r.order_id)===Number(match[1]))
  }
  await route.fulfill({json:rows})
 })

 return {tables,rpcLog}
}

async function login(page:Page){await page.goto('/');await page.getByLabel('Email',{exact:true}).fill('test@example.invalid');await page.getByLabel('Mật khẩu',{exact:true}).fill('test-password');await page.getByRole('button',{name:'Vào workspace'}).click();await expect(page.locator('main h1')).toHaveText('Việc của tôi')}
async function nav(page:Page,label:string){const mobile=await page.locator('.mobile-tabs').isVisible();await page.locator(mobile?'.mobile-tabs':'.sidebar nav').getByRole('button',{name:label,exact:true}).click()}

test('coordinator records payment and assigns a pickup order',async({page})=>{
 await mockSupabase(page);await login(page);await nav(page,'Đơn hàng');await page.getByRole('button',{name:/Khách thử/}).click();await expect(page.getByText('340.000đ',{exact:true}).first()).toBeVisible();await page.getByRole('button',{name:'Ghi nhận / đối soát tiền'}).click();await page.getByLabel('Số tiền thực tế (đồng)').fill('340000');await page.getByLabel('Tên tài khoản / quỹ tiền').fill('test-account');await page.getByLabel('Mã giao dịch ngân hàng').fill('test-payment-1');await page.getByLabel('Nội dung',{exact:true}).fill('Khách thử thanh toán');await page.getByLabel('Đã đối chiếu tiền thực vào/ra; giao dịch chưa ghi lần khác').check();await page.getByRole('button',{name:'Ghi nhận thực thu / chi'}).click();await expect(page.getByText('test-account · TEST-PAYMENT-1')).toBeVisible();await nav(page,'Đơn hàng');await page.getByRole('button',{name:/Khách thử/}).click();await expect(page.locator('.status-pill')).toHaveText('Chờ phân công');await page.getByRole('combobox',{name:'Người phụ trách',exact:true}).selectOption(uid);await page.getByRole('button',{name:'Phân công',exact:true}).click();await expect(page.locator('.status-pill')).toHaveText('Hẹn nhận');
})
test('finance, stock and configuration screens render without overflow',async({page})=>{await mockSupabase(page);await login(page);for(const label of ['Tài chính','Kho','Kiểm tra Form','Cước tham khảo','Cấu hình']){await nav(page,label);await expect(page.locator('main h1')).toHaveText(label);await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual((page.viewportSize()?.width||1280)+1)}})
test('regular member has no finance, Form configuration or admin navigation',async({page})=>{await mockSupabase(page,false);await login(page);await expect(page.locator('.sidebar nav').getByRole('button',{name:'Tài chính',exact:true})).toHaveCount(0);await expect(page.locator('.mobile-tabs').getByRole('button',{name:'Cấu hình',exact:true})).toHaveCount(0)})
test('Form endpoint rejects unauthenticated submissions',async({request})=>{const result=await request.post('/api/form',{data:{schemaVersion:1}});expect(result.status()).toBe(403)})

test('carrier lifecycle runs claim -> label -> packing photo retake/upload -> hand -> finish',async({page})=>{
 const {rpcLog}=await mockSupabase(page,{
  orders:[baseOrder({id:1,internal_code:'F-1',recipient:'Khách liên tỉnh',mode:'carrier',address:'123 Đường Sách, Q1',stage:'Chờ xử lý',owner_id:uid,total:355000,shipping_fee:15000,payment_status:'Đã nhận đủ tiền'})],
 })
 await login(page)
 await page.getByRole('button',{name:/Khách liên tỉnh/}).click()
 await expect(page.locator('.status-pill')).toHaveText('Chờ xử lý')
 await page.getByRole('button',{name:'Nhận xử lý'}).click()
 await expect(page.locator('.status-pill')).toHaveText('Tra hãng trước khi đặt')

 await page.getByLabel('Hãng',{exact:true}).fill('GHN')
 await page.getByLabel('Mã vận đơn',{exact:true}).fill('ghn-888')
 await page.getByLabel('Cước thực tế',{exact:true}).fill('25000')
 await page.getByLabel('Đã tra lịch sử và xác nhận mã này là kiện cần xử lý').check()
 await page.getByRole('button',{name:'Lưu vận đơn'}).click()
 await expect(page.locator('.status-pill')).toHaveText('Chờ ảnh')

 const fileInput=page.getByLabel('Ảnh nhãn, đủ sách và hộp mở')
 await fileInput.setInputFiles({name:'packing.png',mimeType:'image/png',buffer:pngBuffer})
 await expect(page.getByAltText('Ảnh đóng gói đang chọn')).toBeVisible()
 await page.getByRole('button',{name:'Chọn lại ảnh'}).click()
 await expect(page.getByAltText('Ảnh đóng gói đang chọn')).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Chọn lại ảnh'})).toHaveCount(0)

 await fileInput.setInputFiles({name:'packing-2.png',mimeType:'image/png',buffer:pngBuffer})
 await expect(page.getByAltText('Ảnh đóng gói đang chọn')).toBeVisible()
 await page.getByLabel('Đã xem ảnh, kiểm đủ sách và đúng nhãn').check()
 await page.getByRole('button',{name:'Lưu ảnh đã kiểm tra'}).click()
 await expect(page.locator('.status-pill')).toHaveText('Chờ bàn giao')
 await expect(page.getByAltText('Ảnh đóng gói đã lưu')).toBeVisible()

 await page.getByRole('button',{name:'Đã bàn giao cho shipper'}).click()
 await expect(page.locator('.status-pill')).toHaveText('Đang giao')

 await page.getByLabel('Ngày khách thực nhận').fill('2026-12-18')
 await page.getByRole('button',{name:'Xác nhận khách đã nhận'}).click()
 await expect(page.locator('.status-pill')).toHaveText('Hoàn thành')
 expect(rpcLog.operate.map(c=>c.action)).toEqual(['claim','label','photo','hand','finish'])
})

test('editing order note preserves existing appointment',async({page})=>{
 const appointment='2026-12-20T07:30:00.000Z'
 const {rpcLog}=await mockSupabase(page,{
  orders:[baseOrder({id:1,internal_code:'T-1',recipient:'Khách hẹn',stage:'Hẹn nhận',owner_id:uid,payment_status:'Đã nhận đủ tiền',note:'Ghi chú cũ',appointment})],
 })
 await login(page)
 await page.getByRole('button',{name:/Khách hẹn/}).click()
 await page.getByText('Sửa liên hệ và lịch hẹn').click()
 const apptInput=page.getByLabel('Lịch hẹn (giờ địa phương)')
 await expect(apptInput).toHaveValue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
 await page.getByLabel('Ghi chú',{exact:true}).fill('Ghi chú mới')
 await page.getByRole('button',{name:'Lưu',exact:true}).click()
 await expect(page.getByText('Ghi chú mới')).toBeVisible()
 const editCall=rpcLog.operate.find(c=>c.action==='edit')
 expect(editCall).toBeTruthy()
 expect(editCall?.v.note).toBe('Ghi chú mới')
 expect(new Date(String(editCall?.v.appointment)).getTime()).toBe(new Date(appointment).getTime())
})

test('manual intake searches existing phone and shows confirmation for regular member',async({page})=>{
 await mockSupabase(page,{
  coordinator:false,
  orders:[baseOrder({id:10,internal_code:'T-10',recipient:'Khách quen',phone:'0912345678',stage:'Hẹn nhận',owner_id:uid,payment_status:'Đã nhận đủ tiền'})],
 })
 await login(page)
 await nav(page,'Nhập đơn')
 const phoneSearch=page.getByLabel('Tìm SĐT trước')
 await phoneSearch.fill('0912 345 678')
 await expect(page.locator('.match-row')).toContainText('T-10 · Khách quen · Hẹn nhận')

 await phoneSearch.fill('0987654321')
 await expect(page.locator('.match-row')).toHaveCount(0)
 await page.getByLabel('Tên người nhận').fill('Khách mới')
 await page.getByLabel('Số quyển').fill('2')
 await page.getByLabel('Cách nhận').selectOption('pickup')
 await page.getByLabel('Đã kiểm tra đơn có sẵn và xác nhận đây là lần mua mới').check()
 await page.getByRole('button',{name:'Tạo đơn mới'}).click()

 await expect(phoneSearch).toHaveValue('')
 await expect(page.locator('.notice[role="alert"]')).toContainText('Đã tạo đơn #11')
 await expect(page.getByText('Đơn không còn trong danh sách')).toHaveCount(0)
})

test('FormInbox renders customer revision diff without overflow and acknowledges changes',async({page})=>{
 const {rpcLog}=await mockSupabase(page,{
  orders:[baseOrder({id:1,internal_code:'F-1',recipient:'Nguyễn Văn A'})],
  form_sources:[{
   form_id:'form-1',name:'Form đặt sách',mapping:{recipient:'q1',phone:'q2',qty:'q3',mode:'q4'},mapping_version:1,
   last_received_at:'2026-12-18T02:00:00Z',last_sync_at:'2026-12-18T02:05:00Z',catalog:[],
  }],
  form_submissions:[{
   id:50,form_id:'form-1',response_id:'resp-50',submitted_at:'2026-12-18T01:00:00Z',
   status:'Khách sửa phản hồi — cần kiểm tra',order_id:1,
   payload:{answers:[
    {itemId:'q1',title:'Tên người nhận',type:'TEXT',value:'Nguyễn Văn B'},
    {itemId:'q2',title:'Địa chỉ giao hàng rất dài để kiểm tra xuống dòng',type:'TEXT',value:'456 Đường Mới Phường Bến Nghé Quận 1 TP.HCM'},
    {itemId:'q3',title:'Ghi chú thêm',type:'TEXT',value:'Giao buổi chiều'},
   ]},
  }],
  form_response_revisions:[
   {
    id:2,submission_id:50,received_at:'2026-12-18T01:30:00Z',
    payload:{answers:[
     {itemId:'q1',title:'Tên người nhận',type:'TEXT',value:'Nguyễn Văn A'},
     {itemId:'q2',title:'Địa chỉ giao hàng rất dài để kiểm tra xuống dòng',type:'TEXT',value:'123 Đường Cũ Quận 3 TP.HCM'},
     {itemId:'q4',title:'Câu hỏi đã bỏ',type:'TEXT',value:'Không cần nữa'},
    ]},
   },
   {
    id:1,submission_id:50,received_at:'2026-12-18T01:00:00Z',
    payload:{answers:[
     {itemId:'q1',title:'Tên người nhận',type:'TEXT',value:'Nguyễn Văn A'},
     {itemId:'q2',title:'Địa chỉ giao hàng rất dài để kiểm tra xuống dòng',type:'TEXT',value:'123 Đường Cũ Quận 3 TP.HCM'},
    ]},
   },
  ],
 })
 await login(page)
 await nav(page,'Kiểm tra Form')
 const diffBox=page.locator('.revision-diff-pending')
 await expect(diffBox).toBeVisible()
 await expect(diffBox).toContainText('Khách đã sửa phản hồi — cần đối chiếu thay đổi')
 await expect(diffBox).toContainText('Đã sửa')
 await expect(diffBox).toContainText('Thêm mới')
 await expect(diffBox).toContainText('Đã xóa')
 await expect(diffBox.locator('del').first()).toContainText('Nguyễn Văn A')
 await expect(diffBox.locator('ins').first()).toContainText('Nguyễn Văn B')
 await page.getByText('Lịch sử các bản phản hồi trước (2)').click()
 await expect(page.locator('.revision-history-list')).toContainText('Bản lưu #2')
 await expect(page.locator('.revision-history-list')).toContainText('Bản lưu #1')
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual((page.viewportSize()?.width||1280)+1)

 const ackBtn=page.getByRole('button',{name:'Đã đối chiếu và xử lý thay đổi trên đơn'})
 await ackBtn.click()
 expect(rpcLog.acknowledge_form_revision).toEqual([50])
 await expect(page.getByText('Đã ghi nhận đối chiếu thay đổi với đơn')).toBeVisible()
 await expect(ackBtn).toHaveCount(0)
})

test('finance refund approval selection auto-syncs order_id and amount',async({page})=>{
 const {rpcLog}=await mockSupabase(page,{
  orders:[
   baseOrder({id:1,internal_code:'T-1',recipient:'Khách một',total:170000}),
   baseOrder({id:2,internal_code:'T-2',recipient:'Khách hai',total:185000,mode:'carrier',shipping_fee:15000,payment_status:'Đã nhận đủ tiền'}),
  ],
  refund_approvals:[
   {id:6,order_id:1,amount:50000,reason:'Đã chi trước',ledger_id:99},
   {id:7,order_id:2,amount:185000,reason:'Khách hủy đơn',ledger_id:null},
  ],
 })
 await login(page)
 await nav(page,'Tài chính')
 await page.getByLabel('Loại giao dịch').selectOption('refund')
 const approvalSelect=page.getByLabel('Khoản hoàn đã duyệt')
 await expect(approvalSelect.locator('option')).toHaveCount(2)
 await approvalSelect.selectOption('7')
 await expect(page.getByLabel('Đơn liên quan')).toHaveValue('2')
 await expect(page.getByLabel('Số tiền thực tế (đồng)')).toHaveValue('185000')

 await page.getByLabel('Tên tài khoản / quỹ tiền').fill('bank-main')
 await page.getByLabel('Mã giao dịch ngân hàng').fill('ref-7')
 await page.getByLabel('Nội dung',{exact:true}).fill('Hoàn tiền đơn T-2')
 await page.getByLabel('Đã đối chiếu tiền thực vào/ra; giao dịch chưa ghi lần khác').check()
 await page.getByRole('button',{name:'Ghi nhận thực thu / chi'}).click()
 expect(rpcLog.record_money).toHaveLength(1)
 expect(rpcLog.record_money[0]).toMatchObject({kind:'refund',approval_id:'7',order_id:'2',amount:185000})
})

test('incident resolution supports Giao lại and Đang hoàn -> Hoàn hàng split',async({page})=>{
 const {rpcLog}=await mockSupabase(page,{
  orders:[baseOrder({id:1,internal_code:'F-1',recipient:'Khách sự cố',qty:3,mode:'carrier',address:'789 Đường ABC',stage:'Đang giao',owner_id:uid,total:525000,shipping_fee:15000,payment_status:'Đã nhận đủ tiền',carrier:'ghn',tracking:'GHN-123',freight:25000,stock_out:true})],
  shipments:[{id:1,order_id:1,carrier:'ghn',tracking:'GHN-123',freight:25000,handed_at:'2026-12-18T00:00:00Z',received_on:null,outcome:null}],
 })
 await login(page)
 await page.getByRole('button',{name:/Khách sự cố/}).click()

 await page.getByLabel('Vấn đề').fill('Khách hẹn giao lại')
 await page.getByLabel('Hạn phản hồi').fill('2026-12-20')
 await page.getByRole('button',{name:'Tạo sự cố'}).click()
 await page.getByLabel('Kết quả').selectOption('Giao lại')
 await page.getByRole('button',{name:'Lưu kết quả'}).click()
 await expect(page.locator('.status-pill')).toHaveText('Đang giao')
 await expect(page.getByText('Khách hẹn giao lại · Đã giải quyết')).toBeVisible()

 await page.getByLabel('Vấn đề').fill('Khách trả hàng')
 await page.getByLabel('Hạn phản hồi').fill('2026-12-21')
 await page.getByRole('button',{name:'Tạo sự cố'}).click()
 await page.getByLabel('Kết quả').selectOption('Đang hoàn')
 await page.getByRole('button',{name:'Lưu kết quả'}).click()
 await expect(page.locator('.status-pill')).toHaveText('Đang hoàn')
 await expect(page.getByText('Khách trả hàng · Đang xử lý')).toBeVisible()

 await page.getByLabel('Kết quả').selectOption('Hoàn hàng')
 await page.getByLabel('Số sách hoàn bán lại được').fill('2')
 await page.getByLabel('Số sách hoàn bị hỏng').fill('1')
 await page.getByRole('button',{name:'Lưu kết quả'}).click()
 await expect(page.locator('.status-pill')).toHaveText('Đã hoàn')
 await expect(page.getByText('Khách trả hàng · Đã giải quyết')).toBeVisible()
 expect(rpcLog.resolve_case.map(r=>({result:r.result,saleable:r.saleable,damaged:r.damaged}))).toEqual([
  {result:'Giao lại',saleable:0,damaged:0},
  {result:'Đang hoàn',saleable:0,damaged:0},
  {result:'Hoàn hàng',saleable:2,damaged:1},
 ])
})

async function expectNoHorizontalOverflow(page:Page){
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual((page.viewportSize()?.width||1280)+1)
}

test('all workspace screens render without overflow, stale /dat-sach links, and support interactive UI controls',async({page})=>{
  await mockSupabase(page,{
   orders:[
    baseOrder({id:1,internal_code:'T-1',recipient:'Khách chờ tiền',phone:'0900000001',stage:'Chờ tiền',mode:'pickup'}),
    baseOrder({
     id:2,internal_code:'F-2',recipient:'Khách liên tỉnh',phone:'0900000002',qty:2,mode:'carrier',
     address:'456 Đường Nguyễn Huệ, Quận 1, TP.HCM',stage:'Đang giao',owner_id:uid,total:355000,shipping_fee:15000,
     payment_status:'Đã nhận đủ tiền',carrier:'ghn',tracking:'GHN-999',freight:25000,stock_out:true,
    }),
   ],
   shipments:[{id:1,order_id:2,carrier:'ghn',tracking:'GHN-999',freight:25000,handed_at:'2026-12-18T08:00:00Z',received_on:null,outcome:null}],
   incidents:[{id:1,order_id:2,reason:'Hẹn giao lại cuối tuần',handler:uid,due:'2026-12-20',status:'Mới',outcome:null,notes:''}],
   movements:[{id:1,item:'Sách',delta:-2,reason:'Xuất đơn F-2',order_id:2,at:'2026-12-18T08:00:00Z'}],
   ledger:[{id:1,request_id:'req-1',order_id:2,kind:'payment',amount:355000,account:'VCB',transaction_code:'VCB-001',paid_on:'2026-12-18',description:'Thanh toán F-2',evidence:null,actor:uid,at:'2026-12-18T07:00:00Z'}],
   order_summary:[{
    id:2,internal_code:'F-2',recipient:'Khách liên tỉnh',phone:'0900000002',qty:2,mode:'carrier',
    address:'456 Đường Nguyễn Huệ, Quận 1, TP.HCM',stage:'Đang giao',owner_id:uid,claimant:null,total:355000,
    unit_price:170000,shipping_fee:15000,team_rate:30000,payment_status:'Đã nhận đủ tiền',carrier:'ghn',
    tracking:'GHN-999',freight:25000,photo:null,photo_checked:false,received:null,created_at:'2026-12-18T00:00:00Z',
    note:'',appointment:null,version:1,stock_out:true,returned_saleable:0,returned_damaged:0,delivery_method:'carrier',
    paid:355000,refunded:0,outstanding:0,eligible_qty:0,book_revenue:0,team_benefit:0,total_freight:25000,
   }],
   history:[
    {id:2,order_id:2,at:'2026-12-18T08:00:00Z',actor:uid,changes:{stage:'Đang giao',payment_status:'Đã nhận đủ tiền'}},
    {id:1,order_id:2,at:'2026-12-18T06:00:00Z',actor:uid,changes:{stage:'Chờ xử lý',payment_status:'Đã nhận đủ tiền'}},
   ],
   shipping_references:[{
    id:1,reference_kind:'rate',carrier:'GHN',destination:'Hà Nội',area:'Nội thành',weight_grams:4000,
    price_text:'45.000đ',eta:'2-3 ngày',checked_on:'2026-12-17',source_url:'https://example.com/ghn',notes:'Kiện mẫu 4 kg',
   }],
   workspace_audit:[{id:1,entity:'workspace_settings',actor:uid,at:'2026-12-18T05:00:00Z'}],
   form_sources:[{
    form_id:'form-1',name:'Form đặt sách',mapping:{recipient:'q1',phone:'q2',qty:'q3',mode:'q4'},mapping_version:1,
    last_received_at:'2026-12-18T02:00:00Z',last_sync_at:'2026-12-18T02:05:00Z',
    catalog:[
     {itemId:'q1',title:'Tên người nhận',type:'TEXT',value:''},
     {itemId:'q2',title:'SĐT',type:'TEXT',value:''},
     {itemId:'q3',title:'Số quyển',type:'TEXT',value:''},
     {itemId:'q4',title:'Cách nhận',type:'MULTIPLE_CHOICE',value:'',choices:['Nhận trực tiếp','Giao tận nơi']},
    ],
   }],
   form_submissions:[{
    id:50,form_id:'form-1',response_id:'resp-50',submitted_at:'2026-12-18T01:00:00Z',
    status:'Khách sửa phản hồi — cần kiểm tra',order_id:2,
    payload:{answers:[
     {itemId:'q1',title:'Tên người nhận',type:'TEXT',value:'Nguyễn Văn B'},
     {itemId:'q2',title:'SĐT',type:'TEXT',value:'0900000002'},
     {itemId:'q3',title:'Số quyển',type:'TEXT',value:'2'},
     {itemId:'q4',title:'Cách nhận',type:'MULTIPLE_CHOICE',value:'Giao tận nơi'},
    ]},
   }],
   form_response_revisions:[{
    id:1,submission_id:50,received_at:'2026-12-18T00:30:00Z',
    payload:{answers:[
     {itemId:'q1',title:'Tên người nhận',type:'TEXT',value:'Nguyễn Văn A'},
     {itemId:'q2',title:'SĐT',type:'TEXT',value:'0900000002'},
     {itemId:'q3',title:'Số quyển',type:'TEXT',value:'1'},
     {itemId:'q4',title:'Cách nhận',type:'MULTIPLE_CHOICE',value:'Giao tận nơi'},
    ]},
   }],
  })

  // 1. Login screen
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Đăng nhập'})).toBeVisible()
  await expect(page.locator('a[href*="/dat-sach"]')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)

  // Log in -> lands on Việc của tôi
  await page.getByLabel('Email',{exact:true}).fill('test@example.invalid')
  await page.getByLabel('Mật khẩu',{exact:true}).fill('test-password')
  await page.getByRole('button',{name:'Vào workspace'}).click()
  await expect(page.locator('main h1')).toHaveText('Việc của tôi')
  await expectNoHorizontalOverflow(page)

  // 2. Tổng quan + quick-filter chips in Cần chú ý
  await nav(page,'Tổng quan')
  await expect(page.locator('main h1')).toHaveText('Tổng quan')
  await expect(page.locator('.stats-grid section')).toHaveCount(4)
  await expectNoHorizontalOverflow(page)
  const waitPayChip=page.locator('.attention-card .chip',{hasText:'Chờ tiền (1)'})
  await waitPayChip.click()
  await expect(waitPayChip).toHaveClass(/chip-active/)
  await expect(page.locator('.order-row')).toHaveCount(1)
  await expect(page.locator('.order-row')).toContainText('Khách chờ tiền')
  await page.locator('.attention-card .chip',{hasText:'Tất cả (2)'}).click()
  await expect(page.locator('.order-row')).toHaveCount(2)
  await expectNoHorizontalOverflow(page)

  // 3. Đơn hàng + OrderDetail (.order-stepper and .timeline)
  await nav(page,'Đơn hàng')
  await expect(page.locator('main h1')).toHaveText('Đơn hàng')
  await expectNoHorizontalOverflow(page)
  await page.getByRole('button',{name:/Khách liên tỉnh/}).click()
  await expect(page.locator('main h1')).toHaveText('Chi tiết đơn hàng')
  await expect(page.locator('.order-stepper')).toBeVisible()
  await expect(page.locator('.order-stepper .step')).toHaveCount(8)
  await expect(page.locator('.order-stepper .step-active')).toContainText('Đang giao')
  await expect(page.locator('.timeline')).toBeVisible()
  await expect(page.locator('.timeline .timeline-item')).toHaveCount(2)
  await expectNoHorizontalOverflow(page)

  // 4. Nhập đơn (address hides on pickup, live .summary-box updates, zero /dat-sach links)
  await nav(page,'Nhập đơn')
  await expect(page.locator('main h1')).toHaveText('Nhập đơn')
  await expect(page.locator('a[href*="/dat-sach"]')).toHaveCount(0)
  const addressInput=page.getByLabel('Địa chỉ (bắt buộc nếu giao tận nơi)')
  await expect(addressInput).toBeVisible()
  await expect(page.locator('.summary-box')).toContainText('185.000đ')
  await page.getByLabel('Số quyển').fill('3')
  await expect(page.locator('.summary-box')).toContainText('3 × 170.000đ · 15.000đ phí giao')
  await expect(page.locator('.summary-box')).toContainText('525.000đ')
  await page.getByLabel('Cách nhận').selectOption('pickup')
  await expect(addressInput).toHaveCount(0)
  await expect(page.locator('.summary-box')).toContainText('3 × 170.000đ · 0đ phí giao')
  await expect(page.locator('.summary-box')).toContainText('510.000đ')
  await expectNoHorizontalOverflow(page)

  // 5. Kiểm tra Form (.summary-strip, .sync-badge, .mapping-grid, revision diff)
  await nav(page,'Kiểm tra Form')
  await expect(page.locator('main h1')).toHaveText('Kiểm tra Form')
  await expect(page.locator('.summary-strip')).toBeVisible()
  await expect(page.locator('.sync-badge')).toBeVisible()
  await expect(page.locator('.revision-diff-pending')).toBeVisible()
  await page.getByRole('combobox',{name:'Form',exact:true}).selectOption('form-1')
  await expect(page.locator('.mapping-grid').first()).toBeVisible()
  await expectNoHorizontalOverflow(page)

  // 6. Vận chuyển, Sự cố, Kho, Cước tham khảo, Tài chính, Cấu hình
  for(const label of ['Vận chuyển','Sự cố','Kho','Cước tham khảo','Tài chính','Cấu hình']){
   await nav(page,label)
   await expect(page.locator('main h1')).toHaveText(label)
   await expectNoHorizontalOverflow(page)
  }
 })
