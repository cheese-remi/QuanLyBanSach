import {createClient} from '@supabase/supabase-js'
import {authorizedForm} from '../../lib/form-auth'
import {validFormPayload} from '../../lib/form-payload'
export const runtime='nodejs'
export async function POST(req:Request){
 if(!authorizedForm(req))return new Response(null,{status:403})
 const raw=await req.text()
 if(Buffer.byteLength(raw)>1048576)return Response.json({error:'Phản hồi quá lớn'},{status:413})
 let body:unknown
 try{body=JSON.parse(raw)}catch{return Response.json({error:'JSON không hợp lệ'},{status:400})}
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 if(validFormPayload(body)){
  const {data,error}=await db.rpc('receive_form',{payload:body})
  if(error)return Response.json({error:'Chưa lưu được phản hồi'},{status:503})
  const processed=await db.rpc('process_form',{submission_id:data})
  return Response.json({id:data,status:processed.error?'review':processed.data?'created':'review',orderId:processed.data||null})
 }
 // Legacy Apps Script is accepted while the versioned integration is configured.
 if(!body||typeof body!=='object'||Array.isArray(body))return Response.json({error:'Phản hồi không hợp lệ'},{status:422})
 const b=body as Record<string,unknown>
 if('schemaVersion' in b)return Response.json({error:'Phiên bản hoặc cấu trúc phản hồi không hợp lệ'},{status:422})
 if(typeof b.r!=='string'||!b.r.trim()||typeof b.n!=='string'||!b.n.trim()||typeof b.p!=='string'||!b.p.trim()||!Number.isSafeInteger(b.q)||Number(b.q)<1||!['pickup','local','carrier'].includes(String(b.m))||(b.m!=='pickup'&&(typeof b.a!=='string'||!b.a.trim())))return Response.json({error:'Kiểm tra dữ liệu phản hồi'},{status:422})
 const {data,error}=await db.rpc('intake',{r:b.r,n:b.n,p:b.p,q:b.q,m:b.m,a:b.a||'',proof_url:typeof b.proof_url==='string'?b.proof_url:null})
 return Response.json(error?{error:'Chưa lưu được phản hồi'}:{id:data},{status:error?503:200})
}
