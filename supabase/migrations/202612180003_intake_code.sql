-- Codes must also be generated for orders created after workbook alignment.
create function assign_internal_code() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.internal_code is null then
    new.internal_code := case when new.response_id is null then 'T-' else 'F-' end || new.id::text;
  end if;
  new.channel := case when new.response_id is null then 'Nhập tay' else 'Google Form' end;
  return new;
end $$;
create trigger assign_internal_code before insert on orders
for each row execute function assign_internal_code();
