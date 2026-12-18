\set ON_ERROR_STOP on
BEGIN;
select set_config('request.jwt.claim.role','service_role',true);
DO $$
declare sid bigint; oid bigint; repeated bigint; amount bigint;
begin
 sid:=public.receive_form('{"schemaVersion":1,"formId":"__test_form__","responseId":"__test_response__","submittedAt":"2026-12-18T00:00:00Z","answers":[{"itemId":"n","value":"Test"},{"itemId":"p","value":"090 000 0000"},{"itemId":"q","value":"2"},{"itemId":"m","value":"Delivery"},{"itemId":"a","value":"Test address"}]}'::jsonb);
 if public.process_form(sid) is not null then raise exception 'Unmapped response created an order'; end if;
 update public.form_sources set mapping='{"recipient":"n","phone":"p","qty":"q","mode":"m","address":["a"],"modes":{"Delivery":"carrier"}}'::jsonb where form_id='__test_form__';
 oid:=public.process_form(sid);
 if oid is null then raise exception 'Mapped response did not create an order'; end if;
 repeated:=public.process_form(sid);
 if oid is distinct from repeated then raise exception 'Duplicate order'; end if;
 select total into amount from public.orders where id=oid;
 if amount<>355000 then raise exception 'Incorrect total'; end if;
 if not exists(select from public.orders where id=oid and phone='0900000000' and owner_id is null and internal_code like 'F-%') then raise exception 'Invalid normalized order'; end if;
 if has_function_privilege('anon','public.process_form(bigint)','EXECUTE') then raise exception 'Anonymous access'; end if;
 raise notice 'PASS: unmapped review, mapped intake, retry deduplication, price, normalized phone, no assignment before payment, RPC permissions';
end $$;
ROLLBACK;
