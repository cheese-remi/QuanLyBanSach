-- Qualify the argument to distinguish it from the payload column.
create or replace function receive_form(payload jsonb) returns bigint language plpgsql security definer set search_path=public as $$
declare k bigint; ver integer;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Không có quyền'; end if;
 insert into form_sources(form_id,name) values(receive_form.payload->>'formId',receive_form.payload->>'formId') on conflict do nothing;
 select mapping_version into ver from form_sources where form_id=receive_form.payload->>'formId';
 insert into form_submissions(form_id,response_id,submitted_at,payload,mapping_version)
 values(receive_form.payload->>'formId',receive_form.payload->>'responseId',(receive_form.payload->>'submittedAt')::timestamptz,receive_form.payload,ver)
 on conflict(form_id,response_id) do nothing returning id into k;
 if k is null then select id into k from form_submissions where form_id=receive_form.payload->>'formId' and response_id=receive_form.payload->>'responseId'; end if;
 update form_sources set last_received_at=now() where form_id=receive_form.payload->>'formId';
 return k;
end $$;
