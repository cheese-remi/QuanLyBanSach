import type {SupabaseClient} from '@supabase/supabase-js'
export async function readAll<T>(db:SupabaseClient,table:string,orderBy='id'):Promise<T[]>{
 const rows:T[]=[]
 for(let offset=0;;offset+=500){const {data,error}=await db.from(table).select('*').order(orderBy,{ascending:false}).range(offset,offset+499);if(error)throw Error(`Không tải được ${table}: ${error.message}`);rows.push(...(data as T[]));if(data.length<500)return rows}
}
