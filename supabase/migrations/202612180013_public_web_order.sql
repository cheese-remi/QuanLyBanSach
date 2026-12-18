-- Public web customer order form replacing Google Form with idempotent submit_public_order.
create or replace function assign_internal_code() returns trigger language plpgsql set search_path=public as $$
begin
 if new.internal_code is null then
  new.internal_code:=case
   when new.response_id is null or new.response_id like 'manual:%' then 'T-'
   when new.response_id like 'web:%' then 'W-'
   else 'F-'
  end||new.id::text;
 end if;
 new.channel:=case
  when new.response_id is null or new.response_id like 'manual:%' then 'Nhập tay'
  when new.response_id like 'web:%' then 'Web Form'
  else 'Google Form'
 end;
 return new;
end $$;

create or replace function submit_public_order(
 request_id uuid,
 recipient text,
 phone text,
 qty integer,
 mode text,
 address text,
 note text default '',
 evidence_path text default null
) returns table(id bigint,internal_code text,total bigint,stage text)
language plpgsql security definer set search_path=public as $$
declare
 key text;
 clean_name text;
 clean_phone text;
 clean_addr text;
 clean_note text;
 clean_evidence text;
 prior orders;
 created orders;
begin
 if auth.role() is distinct from 'service_role' or request_id is null then
  raise exception 'Không có quyền hoặc thiếu mã yêu cầu';
 end if;
 key:='web:'||request_id::text;
 clean_name:=trim(coalesce(submit_public_order.recipient,''));
 clean_phone:=regexp_replace(coalesce(submit_public_order.phone,''),'[[:space:].()-]','','g');
 clean_addr:=case when submit_public_order.mode='pickup' then '' else trim(coalesce(submit_public_order.address,'')) end;
 clean_note:=trim(coalesce(submit_public_order.note,''));
 clean_evidence:=nullif(trim(coalesce(submit_public_order.evidence_path,'')),'');

 perform pg_advisory_xact_lock(hashtextextended(key,0));
 select * into prior from orders o where o.response_id=key;
 if found then
  if prior.recipient is distinct from clean_name
   or prior.phone is distinct from clean_phone
   or prior.qty is distinct from submit_public_order.qty
   or prior.mode is distinct from submit_public_order.mode
   or coalesce(prior.address,'') is distinct from clean_addr then
   raise exception 'Yêu cầu đã tạo đơn với dữ liệu khác';
  end if;
  if clean_evidence is not null then
   insert into order_evidence(order_id,reference,storage_path)
   values(prior.id,'Ảnh tải lên từ biểu mẫu web',clean_evidence)
   on conflict(order_id) do update set reference=excluded.reference,storage_path=excluded.storage_path,updated_at=now();
  end if;
  return query select prior.id,prior.internal_code,prior.total,prior.stage;
  return;
 end if;

 insert into orders(response_id,recipient,phone,qty,mode,address,note)
 values(key,clean_name,clean_phone,submit_public_order.qty,submit_public_order.mode,clean_addr,clean_note)
 returning * into created;

 if clean_evidence is not null then
  insert into order_evidence(order_id,reference,storage_path)
  values(created.id,'Ảnh tải lên từ biểu mẫu web',clean_evidence)
  on conflict(order_id) do update set reference=excluded.reference,storage_path=excluded.storage_path,updated_at=now();
 end if;

 return query select created.id,created.internal_code,created.total,created.stage;
end $$;

revoke execute on function submit_public_order(uuid,text,text,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function submit_public_order(uuid,text,text,integer,text,text,text,text) to service_role;
