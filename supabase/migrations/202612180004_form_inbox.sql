create table form_sources (
 form_id text primary key,
 name text not null,
 mapping jsonb not null default '{}',
 mapping_version integer not null default 1,
 last_received_at timestamptz
);
create table form_submissions (
 id bigint generated always as identity primary key,
 form_id text not null references form_sources,
 response_id text not null,
 submitted_at timestamptz not null,
 payload jsonb not null,
 mapping_version integer not null,
 status text not null default 'Cần kiểm tra',
 order_id bigint references orders,
 received_at timestamptz not null default now(),
 unique(form_id,response_id)
);
alter table form_sources enable row level security;
alter table form_submissions enable row level security;
create policy sources_read on form_sources for select to authenticated using(exists(select from members where id=auth.uid() and coordinator));
create policy submissions_read on form_submissions for select to authenticated using(exists(select from members where id=auth.uid() and coordinator));
create function receive_form(payload jsonb) returns bigint language plpgsql security definer set search_path=public as $$
declare k bigint; ver integer;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Không có quyền'; end if;
 insert into form_sources(form_id,name) values(payload->>'formId',payload->>'formId') on conflict do nothing;
 select mapping_version into ver from form_sources where form_id=payload->>'formId';
 insert into form_submissions(form_id,response_id,submitted_at,payload,mapping_version)
 values(payload->>'formId',payload->>'responseId',(payload->>'submittedAt')::timestamptz,payload,ver)
 on conflict(form_id,response_id) do nothing returning id into k;
 if k is null then select id into k from form_submissions where form_id=payload->>'formId' and response_id=payload->>'responseId'; end if;
 update form_sources set last_received_at=now() where form_id=payload->>'formId';
 return k;
end $$;
revoke execute on function receive_form(jsonb) from public,anon,authenticated;
grant execute on function receive_form(jsonb) to service_role;
-- Explicit grants are required on projects with default API exposure disabled.
grant select on form_sources, form_submissions to authenticated;
grant all on form_sources, form_submissions to service_role;
grant usage, select on sequence form_submissions_id_seq to service_role;
