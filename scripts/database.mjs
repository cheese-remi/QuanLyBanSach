// Credentials are passed through PostgreSQL environment variables, never argv.
import {spawnSync} from 'node:child_process'
import {readFileSync,readdirSync} from 'node:fs'
const target=process.argv[2]
if(!process.env.DATABASE_URL) throw Error('Cần DATABASE_URL trong .env')
const u=new URL(process.env.DATABASE_URL)
if(!u.password||!u.hostname) throw Error('DATABASE_URL chưa đủ thông tin')
const env={...process.env,PGHOST:u.hostname,PGPORT:u.port||'5432',PGDATABASE:u.pathname.slice(1),PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGSSLMODE:'require',PGCONNECT_TIMEOUT:'15'}
function sql(input){const r=spawnSync('psql',['-X','-v','ON_ERROR_STOP=1','-At'],{input,env,encoding:'utf8'});if(r.status){console.error((r.stderr||'Lỗi PostgreSQL').replaceAll(env.PGPASSWORD,'[redacted]'));process.exit(r.status||1)}if(r.stderr)process.stderr.write(r.stderr.replaceAll(env.PGPASSWORD,'[redacted]'));return r.stdout}
if(target==='migrate'){
 const history=sql("select coalesce(to_regclass('supabase_migrations.schema_migrations')::text,'');").trim()
 if(!history){
  if(sql("select coalesce(to_regclass('public.orders')::text,'');").trim())throw Error('Database đã có orders nhưng thiếu lịch sử migration; cần đối chiếu baseline trước khi chạy.')
  sql('CREATE SCHEMA IF NOT EXISTS supabase_migrations;CREATE TABLE supabase_migrations.schema_migrations(version text primary key,statements text[],name text);')
 }
 const applied=new Set(sql('select version from supabase_migrations.schema_migrations;').trim().split('\n'))
 for(const name of readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort()){
  const version=name.split('_')[0];if(applied.has(version))continue
  const body=readFileSync('supabase/migrations/'+name,'utf8')
  const escape=s=>"'"+s.replaceAll("'","''")+"'"
  sql(`BEGIN;SET LOCAL lock_timeout='10s';SET LOCAL statement_timeout='90s';SELECT pg_advisory_xact_lock(20261218);\n${body}\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (${escape(version)},${escape(name.slice(version.length+1,-4))},ARRAY[${escape(body)}]);COMMIT;`)
  console.log('Applied',name)
 }
}else if(target?.startsWith('tests/')&&target.endsWith('.sql'))console.log(sql(readFileSync(target,'utf8')))
else if(target==='status')console.log(sql('select version,name from supabase_migrations.schema_migrations order by version;'))
else throw Error('Usage: node --env-file=.env scripts/database.mjs migrate|status|tests/file.sql')
