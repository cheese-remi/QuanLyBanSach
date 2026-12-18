import {createClient} from '@supabase/supabase-js'
import {createHash} from 'node:crypto'
import {authorizedForm} from '../../../lib/form-auth'
export const runtime='nodejs'
const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
export async function POST(req:Request){
 if(!authorizedForm(req))return new Response(null,{status:403})
 const q=new URL(req.url).searchParams
 const formId=q.get('formId'),responseId=q.get('responseId'),fileId=q.get('fileId')
 const mime=req.headers.get('content-type')?.split(';')[0]
 if(!formId||!responseId||!fileId||![formId,responseId,fileId].every(v=>v.length<=500)||!mime||!['image/jpeg','image/png','image/webp'].includes(mime))return Response.json({error:'Thông tin ảnh không hợp lệ'},{status:422})
 const bytes=Buffer.from(await req.arrayBuffer())
 if(!bytes.length||bytes.length>3145728)return Response.json({error:'Ảnh tối đa 3 MB qua Form'},{status:413})
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 const submission=await db.from('form_submissions').select('id').eq('form_id',formId).eq('response_id',responseId).single()
 if(submission.error)return Response.json({error:'Chưa nhận phản hồi gốc'},{status:409})
 const path=hash(formId)+'/'+hash(responseId)+'/'+hash(fileId)
 const upload=await db.storage.from('form-evidence').upload(path,bytes,{contentType:mime,upsert:true})
 if(upload.error)return Response.json({error:'Chưa lưu được minh chứng'},{status:503})
 const saved=await db.from('submission_evidence').upsert({submission_id:submission.data.id,file_id:fileId,storage_path:path,mime},{onConflict:'submission_id,file_id'})
 return Response.json(saved.error?{error:'Chưa liên kết được minh chứng'}:{ok:true},{status:saved.error?503:200})
}
