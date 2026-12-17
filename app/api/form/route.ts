import {createClient} from '@supabase/supabase-js'
export async function POST(req:Request){
 if(!process.env.FORM_SECRET || req.headers.get('authorization')!=='Bearer '+process.env.FORM_SECRET) return new Response(null,{status:403})
 const body=await req.json()
 if(typeof body.r!=='string'||!body.r.trim()) return new Response(null,{status:400})
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!)
 const {data,error}=await db.rpc('intake',body)
 return Response.json(error?{error:'Kiểm tra dữ liệu'}:{id:data},{status:error?400:200})
}
