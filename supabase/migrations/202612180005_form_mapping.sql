create function configure_form(source_id text, field_mapping jsonb) returns void
language plpgsql security definer set search_path=public as $$
begin
 if not exists(select from members where id=auth.uid() and coordinator) then raise exception 'Không có quyền'; end if;
 if jsonb_typeof(field_mapping) <> 'object' then raise exception 'Ánh xạ không hợp lệ'; end if;
 update form_sources set mapping=field_mapping,mapping_version=mapping_version+1 where form_id=source_id;
 if not found then raise exception 'Không tìm thấy Form'; end if;
end $$;
revoke execute on function configure_form(text,jsonb) from public,anon;
grant execute on function configure_form(text,jsonb) to authenticated;
