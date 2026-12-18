-- Keep changed responses and restrict bank evidence to finance.
alter table form_sources add column catalog jsonb not null default '[]';
alter table form_sources add column last_sync_at timestamptz;
create table form_response_revisions (
 id bigint generated always as identity primary key,
 submission_id bigint not null references form_submissions,
 payload jsonb not null,
 received_at timestamptz not null default now()
);
alter table form_response_revisions enable row level security;
create policy revisions_read on form_response_revisions for select to authenticated using(is_coordinator());
grant select on form_response_revisions to authenticated;
create table order_evidence (
 order_id bigint primary key references orders,
 reference text,
 storage_path text,
 updated_at timestamptz not null default now()
);
alter table order_evidence enable row level security;
create policy evidence_read on order_evidence for select to authenticated using(is_finance());
grant select on order_evidence to authenticated;
insert into order_evidence(order_id,reference) select id,proof from orders where proof is not null;
create or replace function audit_order() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into history(order_id,changes) values(new.id,to_jsonb(new)-'proof');return new;end $$;
update history set changes=changes-'proof' where changes ? 'proof';
update orders set proof=null where proof is not null;
create function protect_order_evidence() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.proof is not null then
  insert into order_evidence(order_id,reference) values(new.id,new.proof) on conflict(order_id) do update set reference=excluded.reference,updated_at=now();
  update orders set proof=null where id=new.id;
 end if;
 return new;
end $$;
create trigger protect_order_evidence after insert on orders for each row execute function protect_order_evidence();
revoke execute on function protect_order_evidence() from public,anon,authenticated;
create or replace function receive_form(payload jsonb) returns bigint language plpgsql security definer set search_path=public as $$
declare s form_submissions; ver integer;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Không có quyền'; end if;
 insert into form_sources(form_id,name,catalog) values(receive_form.payload->>'formId',coalesce(receive_form.payload->>'formTitle',receive_form.payload->>'formId'),coalesce(receive_form.payload->'catalog','[]')) on conflict(form_id) do update set catalog=case when jsonb_array_length(coalesce(receive_form.payload->'catalog','[]'))>0 then receive_form.payload->'catalog' else form_sources.catalog end;
 select mapping_version into ver from form_sources where form_id=receive_form.payload->>'formId';
 insert into form_submissions(form_id,response_id,submitted_at,payload,mapping_version)
 values(receive_form.payload->>'formId',receive_form.payload->>'responseId',(receive_form.payload->>'submittedAt')::timestamptz,receive_form.payload,ver)
 on conflict(form_id,response_id) do nothing;
 select * into s from form_submissions where form_id=receive_form.payload->>'formId' and response_id=receive_form.payload->>'responseId' for update;
 if s.payload->'answers' is distinct from receive_form.payload->'answers' then
  insert into form_response_revisions(submission_id,payload) values(s.id,s.payload);
  update form_submissions set payload=receive_form.payload,status=case when order_id is null then 'Cần kiểm tra' else 'Khách sửa phản hồi — cần kiểm tra' end where id=s.id;
 end if;
 update form_sources set last_received_at=now() where form_id=receive_form.payload->>'formId';
 return s.id;
end $$;
-- Named parameters are qualified where a column has the same name.
create table stock_requests (
 request_id uuid primary key,
 operation text not null,
 entry jsonb not null,
 actor uuid not null references members,
 at timestamptz not null default now()
);
alter table stock_requests enable row level security;
create function record_stock(request_id uuid,operation text,entry jsonb) returns void language plpgsql security definer set search_path=public as $$
declare prior stock_requests;
begin
 if not exists(select from members where id=auth.uid() and (coordinator or stockkeeper)) then raise exception 'Cần quyền kho'; end if;
 perform pg_advisory_xact_lock(hashtextextended(request_id::text,0));
 select * into prior from stock_requests s where s.request_id=record_stock.request_id;
 if found then
  if prior.operation is distinct from operation or prior.entry is distinct from entry or prior.actor<>auth.uid() then raise exception 'Mã yêu cầu đã sử dụng';end if;
  return;
 end if;
 if operation='adjust' then perform adjust_stock(entry->>'product',(entry->>'quantity')::integer,entry->>'explanation');
 elsif operation='supply' then perform record_supply(entry);
 else raise exception 'Nghiệp vụ kho không hợp lệ';end if;
 insert into stock_requests(request_id,operation,entry,actor) values(request_id,operation,entry,auth.uid());
end $$;
revoke execute on function record_stock(uuid,text,jsonb) from public,anon;
grant execute on function record_stock(uuid,text,jsonb) to authenticated;
revoke execute on function adjust_stock(text,integer,text),record_supply(jsonb) from authenticated;
create table submission_evidence (
 submission_id bigint not null references form_submissions,
 file_id text not null,
 storage_path text not null,
 mime text not null,
 primary key(submission_id,file_id)
);
alter table submission_evidence enable row level security;
create policy submission_evidence_read on submission_evidence for select to authenticated using(is_finance());
grant select on submission_evidence to authenticated;
grant all on submission_evidence to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('form-evidence','form-evidence',false,3145728,array['image/jpeg','image/png','image/webp']);
create policy form_evidence_read on storage.objects for select to authenticated using(bucket_id='form-evidence' and is_finance());
create function order_evidence_files(k bigint) returns table(reference text,storage_path text) language plpgsql security definer set search_path=public as $$
begin
 if not is_finance() then raise exception 'Cần quyền tài chính';end if;
 return query select e.reference,e.storage_path from order_evidence e where e.order_id=k
 union all select null::text,e.storage_path from submission_evidence e join form_submissions s on s.id=e.submission_id where s.order_id=k;
end $$;
revoke execute on function order_evidence_files(bigint) from public,anon;
grant execute on function order_evidence_files(bigint) to authenticated;
create function sync_form_catalog(form_id text,title text,catalog jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.role() is distinct from 'service_role' or jsonb_typeof(catalog) is distinct from 'array' then raise exception 'Không có quyền hoặc danh mục không hợp lệ';end if;
 insert into form_sources(form_id,name,catalog,last_sync_at) values(form_id,title,catalog,now())
 on conflict on constraint form_sources_pkey do update set name=excluded.name,catalog=excluded.catalog,last_sync_at=now();
end $$;
revoke execute on function sync_form_catalog(text,text,jsonb) from public,anon,authenticated;
grant execute on function sync_form_catalog(text,text,jsonb) to service_role;
create function acknowledge_form_revision(submission_id bigint) returns void language plpgsql security definer set search_path=public as $$
begin
 if not is_coordinator() then raise exception 'Cần quyền điều phối';end if;
 update form_submissions set status='Đã tạo đơn' where id=submission_id and order_id is not null;
 if not found then raise exception 'Phản hồi chưa có đơn để đối chiếu';end if;
end $$;
revoke execute on function acknowledge_form_revision(bigint) from public,anon;
grant execute on function acknowledge_form_revision(bigint) to authenticated;
