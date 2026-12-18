create table form_mapping_versions (
 form_id text not null references form_sources,
 version integer not null,
 mapping jsonb not null,
 actor uuid references members,
 created_at timestamptz not null default now(),
 primary key(form_id,version)
);
alter table form_mapping_versions enable row level security;
grant select on form_mapping_versions to authenticated;
create policy mapping_history_read on form_mapping_versions for select to authenticated using(exists(select from members where id=auth.uid() and coordinator));
create or replace function configure_form(source_id text, field_mapping jsonb) returns void
language plpgsql security definer set search_path=public as $$
declare ver integer;
begin
 if not exists(select from members where id=auth.uid() and coordinator) then raise exception 'Không có quyền'; end if;
 if jsonb_typeof(field_mapping) is distinct from 'object' then raise exception 'Ánh xạ không hợp lệ'; end if;
 update form_sources set mapping=field_mapping,mapping_version=mapping_version+1 where form_id=source_id returning mapping_version into ver;
 if not found then raise exception 'Không tìm thấy Form'; end if;
 insert into form_mapping_versions values(source_id,ver,field_mapping,auth.uid(),now());
end $$;
create function form_value(answers jsonb, item_id text) returns text language sql immutable set search_path=public as $$
 select value->>'value' from jsonb_array_elements(answers) where value->>'itemId'=item_id limit 1
$$;
create function process_form(submission_id bigint) returns bigint language plpgsql security definer set search_path=public as $$
declare s form_submissions; src form_sources; n text; p text; q text; m text; a text; proof text; k bigint;
begin
 if auth.role() is distinct from 'service_role' and not exists(select from members where id=auth.uid() and coordinator) then raise exception 'Không có quyền'; end if;
 select * into s from form_submissions where id=submission_id for update;
 if not found then raise exception 'Không tìm thấy phản hồi'; end if;
 if s.order_id is not null then return s.order_id; end if;
 select * into src from form_sources where form_id=s.form_id;
 n:=form_value(s.payload->'answers',src.mapping->>'recipient');
 p:=regexp_replace(form_value(s.payload->'answers',src.mapping->>'phone'),'[[:space:].()-]','','g');
 q:=form_value(s.payload->'answers',src.mapping->>'qty');
 m:=src.mapping->'modes'->>form_value(s.payload->'answers',src.mapping->>'mode');
 select string_agg(nullif(trim(form_value(s.payload->'answers',item.value)),''),', ' order by item.ord) into a
 from jsonb_array_elements_text(coalesce(src.mapping->'address','[]'::jsonb)) with ordinality item(value,ord);
 proof:=form_value(s.payload->'answers',src.mapping->>'proof');
 if coalesce(trim(n),'')='' or coalesce(p,'')='' or coalesce(q,'') !~ '^[1-9][0-9]{0,5}$' or m is null or m not in ('pickup','local','carrier') or (m<>'pickup' and coalesce(trim(a),'')='') then
  update form_submissions set status='Cần kiểm tra',mapping_version=src.mapping_version where id=s.id;
  return null;
 end if;
 insert into orders(response_id,recipient,phone,qty,mode,address,proof,owner_id)
 values('form:'||s.form_id||':'||s.response_id,trim(n),p,q::integer,m,case when m='pickup' then '' else a end,proof,null) returning id into k;
 update form_submissions set order_id=k,status='Đã tạo đơn',mapping_version=src.mapping_version where id=s.id;
 return k;
end $$;
revoke execute on function process_form(bigint) from public,anon;
grant execute on function process_form(bigint) to authenticated,service_role;
