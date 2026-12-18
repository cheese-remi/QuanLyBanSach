import {createClient,type SupabaseClient} from '@supabase/supabase-js'
let client:SupabaseClient|undefined
export function browserDatabase(){
 if(!client)client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL||'http://localhost:54321',process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'local')
 return client
}
