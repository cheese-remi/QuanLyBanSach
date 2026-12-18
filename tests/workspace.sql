\set ON_ERROR_STOP on
BEGIN;
\i tests/operations-body.sql
RESET ROLE;
select set_config('request.jwt.claim.role','service_role',true);
DO $$
declare sid bigint;oid bigint;v jsonb;actor uuid;
begin
 v:='{"schemaVersion":1,"formId":"__revisions__","formTitle":"Test form","responseId":"r1","submittedAt":"2026-12-18T00:00:00Z","catalog":[],"answers":[{"itemId":"n","value":"Original"},{"itemId":"p","value":"0900000000"},{"itemId":"q","value":"1"},{"itemId":"m","value":"Pickup"},{"itemId":"proof","value":["private-file-id"]}]}'::jsonb;
 sid:=receive_form(v);
 update form_sources set mapping='{"recipient":"n","phone":"p","qty":"q","mode":"m","proof":"proof","modes":{"Pickup":"pickup"}}'::jsonb where form_id='__revisions__';
 oid:=process_form(sid);
 if oid is null then raise exception 'Missing order';end if;
 if (select proof from orders where id=oid) is not null then raise exception 'Proof leaked into operations';end if;
 if not exists(select from order_evidence where order_id=oid) then raise exception 'Evidence not preserved';end if;
 if exists(select from history where order_id=oid and changes ? 'proof') then raise exception 'Proof leaked in audit';end if;
 v:=jsonb_set(v,'{answers,0,value}','"Changed"');
 perform receive_form(v);
 if (select recipient from orders where id=oid)<>'Original' then raise exception 'Changed response overwrote order';end if;
 if not exists(select from form_response_revisions where submission_id=sid) then raise exception 'Missing revision';end if;
 perform receive_form(v);
 if (select count(*) from form_response_revisions where submission_id=sid)<>1 then raise exception 'Duplicate revision';end if;
 perform sync_form_catalog('__catalog__','Catalog','[{"itemId":"m","title":"Mode","type":"MULTIPLE_CHOICE","choices":["Pickup"]}]'::jsonb);
 if not exists(select from form_sources where form_id='__catalog__' and last_sync_at is not null) then raise exception 'Catalog not synchronized';end if;
 select id into actor from test_people where label='coordinator';perform set_config('request.jwt.claim.sub',actor::text,true);perform set_config('request.jwt.claim.role','authenticated',true);
 perform record_stock('00000000-0000-0000-0000-000000000001','adjust','{"product":"Hộp carton","quantity":10,"explanation":"Fixture"}');
 perform record_stock('00000000-0000-0000-0000-000000000001','adjust','{"product":"Hộp carton","quantity":10,"explanation":"Fixture"}');
 if (select count(*) from stock_requests where request_id='00000000-0000-0000-0000-000000000001')<>1 then raise exception 'Stock retry failed';end if;
 raise notice 'PASS: evidence privacy, form revisions, catalog synchronization, idempotent stock';
end $$;
ROLLBACK;
