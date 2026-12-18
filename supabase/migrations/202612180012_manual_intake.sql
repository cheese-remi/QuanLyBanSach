-- Retrying a manual submission after a lost response must not create another order.
create or replace function assign_internal_code() returns trigger language plpgsql set search_path=public as $$
begin
 if new.internal_code is null then
  new.internal_code:=case when new.response_id is null or new.response_id like 'manual:%' then 'T-' else 'F-' end||new.id::text;
 end if;
 new.channel:=case when new.response_id is null or new.response_id like 'manual:%' then 'Nhập tay' else 'Google Form' end;
 return new;
end $$;
create function intake_manual(request_id uuid,recipient text,phone text,qty integer,mode text,address text) returns bigint language plpgsql security definer set search_path=public as $$
declare key text; k bigint; prior orders;
begin
 if not active_member() or request_id is null then raise exception 'Không có quyền hoặc thiếu mã yêu cầu';end if;
 key:='manual:'||auth.uid()::text||':'||request_id::text;
 perform pg_advisory_xact_lock(hashtextextended(key,0));
 select * into prior from orders where response_id=key;
 if found then
  if prior.recipient is distinct from trim(recipient) or prior.phone is distinct from regexp_replace(phone,'[[:space:].()-]','','g') or prior.qty is distinct from qty or prior.mode is distinct from mode or prior.address is distinct from address then raise exception 'Yêu cầu đã tạo đơn với dữ liệu khác';end if;
  return prior.id;
 end if;
 insert into orders(response_id,recipient,phone,qty,mode,address) values(key,trim(recipient),regexp_replace(phone,'[[:space:].()-]','','g'),qty,mode,address) returning id into k;
 return k;
end $$;
revoke execute on function intake_manual(uuid,text,text,integer,text,text) from public,anon;
grant execute on function intake_manual(uuid,text,text,integer,text,text) to authenticated;
