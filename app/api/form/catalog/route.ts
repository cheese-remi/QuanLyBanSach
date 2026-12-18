import {createClient} from '@supabase/supabase-js'
import {authorizedForm} from '../../../lib/form-auth'
import {validFormPayload} from '../../../lib/form-payload'
export async function POST(req:Request){
 if(!authorizedForm(req))return new Response(null,{status:403})
 let body:unknown
 try{body=await req.json()}catch{return Response.json({error:'JSON không hợp lệ'},{status:400})}
 const candidate=body&&typeof body==='object'?{...body,schemaVersion:1,responseId:'catalog',submittedAt:new Date().toISOString(),answers:[]}:null
 if(!validFormPayload(candidate)||!candidate.catalog)return Response.json({error:'Danh mục không hợp lệ'},{status:422})
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 const result=await db.rpc('sync_form_catalog',{form_id:candidate.formId,title:candidate.formTitle||candidate.formId,catalog:candidate.catalog})
 return Response.json(result.error?{error:'Chưa cập nhật được danh mục'}:{ok:true},{status:result.error?503:200})
}
