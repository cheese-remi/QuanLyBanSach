-- Complete operations with server-enforced transitions and an append-only ledger.
create function is_coordinator() returns boolean language sql stable security definer set search_path=public as $$ select exists(select from members where id=auth.uid() and coordinator) $$;
create function is_finance() returns boolean language sql stable security definer set search_path=public as $$ select exists(select from members where id=auth.uid() and (cashier or coordinator)) $$;
create or replace function allowed(o orders) returns boolean language sql stable set search_path=public as $$ select exists(select from members where id=auth.uid() and (coordinator or cashier or id=o.owner_id)) $$;
alter table members drop constraint if exists members_route_key;
alter table members add column stockkeeper boolean not null default false;
create table workspace_settings (
 id boolean primary key default true check(id),
 unit_price integer not null default 170000 check(unit_price>0),
 shipping_fee integer not null default 15000 check(shipping_fee>=0),
 team_rate integer not null default 30000 check(team_rate>=0),
 fund_rate numeric check(fund_rate between 0 and 100)
);
insert into workspace_settings(id) values(true);
alter table workspace_settings enable row level security;
create policy settings_read on workspace_settings for select to authenticated using(active_member());
grant select on workspace_settings to authenticated;
alter table orders add column unit_price integer not null default 170000 check(unit_price>0);
alter table orders add column shipping_fee integer not null default 0 check(shipping_fee>=0);
alter table orders add column team_rate integer not null default 30000 check(team_rate>=0);
alter table orders add column created_at timestamptz not null default now();
alter table orders add column note text not null default '';
alter table orders add column appointment timestamptz;
alter table orders add column version integer not null default 1;
alter table orders add column stock_out boolean not null default false;
alter table orders add column returned_saleable integer not null default 0 check(returned_saleable>=0);
alter table orders add column returned_damaged integer not null default 0 check(returned_damaged>=0);
alter table orders add column delivery_method text check(delivery_method in ('team','carrier'));
alter table orders add column photo_checked boolean not null default false;
alter table orders alter column total drop expression;
update orders set shipping_fee=case when mode='pickup' then 0 else 15000 end, stock_out=stage in ('Đang giao','Hoàn thành','Đã hoàn');
create function snapshot_order() returns trigger language plpgsql security definer set search_path=public as $$
declare settings workspace_settings;
begin
 if tg_op='INSERT' then
  select * into settings from workspace_settings where id;
  new.unit_price:=settings.unit_price; new.shipping_fee:=case when new.mode='pickup' then 0 else settings.shipping_fee end; new.team_rate:=settings.team_rate;
 else new.version:=old.version+1;
 end if;
 new.total:=new.qty::bigint*new.unit_price+new.shipping_fee;
 return new;
end $$;
create trigger snapshot_order before insert or update on orders for each row execute function snapshot_order();

create table ledger (
 id bigint generated always as identity primary key,
 request_id uuid not null unique,
 order_id bigint references orders,
 kind text not null check(kind in ('payment','income','expense','refund','fund_transfer')),
 amount bigint not null check(amount>0),
 account text not null check(trim(account)<>''),
 transaction_code text not null check(trim(transaction_code)<>''),
 paid_on date not null,
 description text not null,
 evidence text,
 actor uuid not null references members,
 at timestamptz not null default now(),
 unique(account,transaction_code),
 check(kind not in ('payment','refund') or order_id is not null)
);
alter table ledger enable row level security;
create policy ledger_read on ledger for select to authenticated using(is_finance());
grant select on ledger to authenticated;
-- Carry forward any real entries already recorded in the legacy tables.
insert into ledger(request_id,order_id,kind,amount,account,transaction_code,paid_on,description,evidence,actor)
 select gen_random_uuid(),order_id,'payment',amount,'legacy',upper(trim(transaction_code)),paid_on,'Thanh toán trước cập nhật',evidence,confirmed_by from payments where status='Đã ghi nhận';
insert into ledger(request_id,order_id,kind,amount,account,transaction_code,paid_on,description,evidence,actor)
 select gen_random_uuid(),order_id,'expense',amount,'legacy',upper(trim(transaction_code)),spent_on,description,evidence,actor from expenses;
-- Restrict old finance tables too; writes now go through the ledger RPC.
drop policy payment_read on payments; drop policy expense_read on expenses;
create policy payment_read on payments for select to authenticated using(is_finance());
create policy expense_read on expenses for select to authenticated using(is_finance());

create table refund_approvals (
 id bigint generated always as identity primary key,
 order_id bigint not null references orders,
 amount bigint not null check(amount>0),
 reason text not null check(trim(reason)<>''),
 approved_by uuid not null references members,
 at timestamptz not null default now(),
 ledger_id bigint unique references ledger
);
alter table refund_approvals enable row level security;
create policy refund_read on refund_approvals for select to authenticated using(is_finance());
grant select on refund_approvals to authenticated;

create table shipments (
 id bigint generated always as identity primary key,
 order_id bigint not null references orders,
 carrier text not null,
 tracking text,
 freight integer not null check(freight>=0),
 created_at timestamptz not null default now(),
 handed_at timestamptz,
 received_on date,
 outcome text,
 unique(carrier,tracking)
);
insert into shipments(order_id,carrier,tracking,freight,received_on) select id,coalesce(carrier,'Chưa ghi hãng'),tracking,coalesce(freight,0),received from orders where tracking is not null;
alter table shipments enable row level security;
create policy shipment_read on shipments for select to authenticated using(exists(select from orders o where o.id=order_id));
grant select on shipments to authenticated;
alter table incidents add column status text not null default 'Mới';
alter table incidents add column notes text not null default '';
alter table incidents add column created_at timestamptz not null default now();

create table fund_allocations (
 id bigint generated always as identity primary key,
 period text not null unique check(trim(period)<>''),
 amount bigint not null check(amount>=0),
 reason text not null,
 actor uuid not null references members,
 at timestamptz not null default now()
);
alter table fund_allocations enable row level security;
create policy fund_read on fund_allocations for select to authenticated using(is_finance());
grant select on fund_allocations to authenticated;
create table reconciliation_periods (
 id bigint generated always as identity primary key,
 starts_on date not null,
 ends_on date not null check(ends_on>=starts_on),
 snapshot jsonb not null,
 note text not null,
 actor uuid not null references members,
 at timestamptz not null default now(),
 unique(starts_on,ends_on)
);
alter table reconciliation_periods enable row level security;
create policy period_read on reconciliation_periods for select to authenticated using(is_finance());
grant select on reconciliation_periods to authenticated;

create function payment_received(k bigint) returns bigint language sql stable security definer set search_path=public as $$ select coalesce(sum(amount),0)::bigint from ledger where order_id=k and kind='payment' $$;
create function refresh_payment(k bigint) returns void language plpgsql security definer set search_path=public as $$
declare o orders; paid bigint; refunded bigint;
begin
 select * into o from orders where id=k for update;
 paid:=payment_received(k);
 select coalesce(sum(amount),0) into refunded from ledger where order_id=k and kind='refund';
 update orders set refund_amount=refunded,payment_status=case when refunded>=paid and refunded>0 then 'Đã hoàn tiền' when refunded>0 then 'Hoàn một phần' when paid=0 then 'Chờ xác minh' when paid<total then 'Thiếu tiền' when paid>total then 'Tiền dư' else 'Đã nhận đủ tiền' end,
 stage=case when stage='Chờ tiền' and paid>=total then 'Chờ phân công' else stage end where id=k;
end $$;
create function record_money(entry jsonb) returns bigint language plpgsql security definer set search_path=public as $$
declare k bigint; rid uuid; existing ledger; approval refund_approvals; result bigint; o orders; kind text; amount bigint;
begin
 if not is_finance() then raise exception 'Chỉ người có quyền tài chính được ghi giao dịch'; end if;
 rid:=(entry->>'request_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(rid::text,0));
 select * into existing from ledger where request_id=rid;
 if found then
  if existing.kind is distinct from entry->>'kind' or existing.amount is distinct from (entry->>'amount')::bigint or existing.order_id is distinct from nullif(entry->>'order_id','')::bigint or existing.account is distinct from lower(trim(entry->>'account')) or existing.transaction_code is distinct from upper(trim(entry->>'transaction_code')) or existing.paid_on is distinct from (entry->>'paid_on')::date then raise exception 'Mã yêu cầu đã dùng với dữ liệu khác'; end if;
  return existing.id;
 end if;
 k:=nullif(entry->>'order_id','')::bigint;kind:=entry->>'kind';amount:=(entry->>'amount')::bigint;
 if coalesce(trim(entry->>'description'),'')='' or coalesce(trim(entry->>'account'),'')='' or coalesce(trim(entry->>'transaction_code'),'')='' then raise exception 'Thiếu nội dung, tài khoản hoặc mã giao dịch'; end if;
 if k is not null then select * into o from orders where id=k for update; if not found then raise exception 'Không tìm thấy đơn'; end if; end if;
 if kind='fund_transfer' then
  perform pg_advisory_xact_lock(20261221);
  if amount+coalesce((select sum(l.amount) from ledger l where l.kind='fund_transfer'),0)>coalesce((select sum(f.amount) from fund_allocations f),0) then raise exception 'Chuyển vượt khoản dành cho quỹ đã duyệt';end if;
 end if;
 if kind='refund' then
  select * into approval from refund_approvals where id=(entry->>'approval_id')::bigint for update;
  if approval.id is null or approval.order_id<>k or approval.amount<>amount or approval.ledger_id is not null then raise exception 'Cần khoản hoàn đã được duyệt, chưa thực chi'; end if;
  if amount+coalesce((select sum(l.amount) from ledger l where l.order_id=k and l.kind='refund'),0)>payment_received(k) then raise exception 'Hoàn vượt tiền thực nhận'; end if;
 end if;
 insert into ledger(request_id,order_id,kind,amount,account,transaction_code,paid_on,description,evidence,actor)
 values(rid,k,kind,amount,lower(trim(entry->>'account')),upper(trim(entry->>'transaction_code')),(entry->>'paid_on')::date,trim(entry->>'description'),nullif(entry->>'evidence',''),auth.uid()) returning id into result;
 if kind='refund' then update refund_approvals set ledger_id=result where id=approval.id; end if;
 if k is not null then perform refresh_payment(k); end if;
 return result;
end $$;
create function approve_refund(k bigint,amount bigint,reason text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not is_coordinator() then raise exception 'Chỉ điều phối duyệt hoàn tiền'; end if;
 perform 1 from orders where id=k for update;
 if not found or amount<=0 or coalesce(trim(reason),'')='' then raise exception 'Kiểm tra đơn, số tiền và lý do'; end if;
 if amount+coalesce((select sum(r.amount) from refund_approvals r where r.order_id=k),0)>payment_received(k) then raise exception 'Tổng duyệt hoàn vượt tiền đã nhận'; end if;
 insert into refund_approvals(order_id,amount,reason,approved_by) values(k,amount,reason,auth.uid());
end $$;

create or replace function intake(r text,n text,p text,q integer,m text,a text,proof_url text default null) returns bigint language plpgsql security definer set search_path=public as $$
declare k bigint;
begin
 if (r is not null and auth.role() is distinct from 'service_role') or (r is null and not active_member()) then raise exception 'Không có quyền'; end if;
 insert into orders(response_id,recipient,phone,qty,mode,address,proof) values(r,n,regexp_replace(p,'[[:space:].()-]','','g'),q,m,a,proof_url) on conflict(response_id) do nothing returning id into k;
 return coalesce(k,(select id from orders where response_id=r));
end $$;

create or replace function operate(k bigint,action text,v jsonb default '{}') returns void language plpgsql security definer set search_path=public as $$
declare o orders; u members; target uuid; sh bigint; actual_received date;
begin
 select * into o from orders where id=k for update;
 select * into u from members where id=auth.uid();
 if u.id is null or o.id is null or not coalesce((u.coordinator or u.id=o.owner_id),false) then raise exception 'Không có quyền xử lý đơn'; end if;
 if v ? 'version' and (v->>'version')::integer<>o.version then raise exception 'Đơn vừa thay đổi. Tải lại trước khi thao tác'; end if;
 case action
 when 'pay' then raise exception 'Ghi giao dịch thực nhận trong Thanh toán';
 when 'assign' then
  if u.coordinator is distinct from true or payment_received(k)-coalesce((select sum(amount) from ledger where order_id=k and kind='refund'),0)<o.total or o.stage not in ('Chờ phân công','Chờ xử lý','Hẹn nhận','Chờ tiền') then raise exception 'Chỉ phân công đơn đủ tiền, trước khi nhận xử lý'; end if;
  target:=(v->>'owner')::uuid;
  if not exists(select from members where id=target) then raise exception 'Thành viên không tồn tại'; end if;
  update orders set owner_id=target,claimant=null,stage=case when mode='pickup' then 'Hẹn nhận' else 'Chờ xử lý' end where id=k;
 when 'edit' then
  if o.stage not in ('Chờ tiền','Chờ phân công','Chờ xử lý','Hẹn nhận') then raise exception 'Liên hệ hãng và ghi sự cố khi đơn đã xử lý'; end if;
  update orders set recipient=coalesce(nullif(trim(v->>'recipient'),''),recipient),phone=coalesce(nullif(regexp_replace(v->>'phone','[[:space:].()-]','','g'),''),phone),address=coalesce(v->>'address',address),note=coalesce(v->>'note',note),appointment=nullif(v->>'appointment','')::timestamptz where id=k;
 when 'claim' then
  if o.stage<>'Chờ xử lý' or payment_received(k)-coalesce((select sum(amount) from ledger where order_id=k and kind='refund'),0)<o.total then raise exception 'Đơn chưa sẵn sàng'; end if;
  if v->>'delivery_method'='team' then
   insert into shipments(order_id,carrier,freight) values(k,'Team tự giao',(v->>'freight')::integer);
  end if;
  update orders set claimant=u.id,delivery_method=coalesce(v->>'delivery_method','carrier'),stage=case when v->>'delivery_method'='team' then 'Chờ ảnh' else 'Tra hãng trước khi đặt' end,carrier=case when v->>'delivery_method'='team' then 'Team tự giao' else null end,freight=case when v->>'delivery_method'='team' then (v->>'freight')::integer else null end where id=k;
 when 'label' then
  if o.stage<>'Tra hãng trước khi đặt' or not coalesce((o.claimant=u.id or u.coordinator),false) or (v->>'checked') is distinct from 'true' or coalesce(trim(v->>'tracking'),'')='' or coalesce(trim(v->>'carrier'),'')='' then raise exception 'Kiểm tra lịch sử hãng và mã vận đơn'; end if;
  insert into shipments(order_id,carrier,tracking,freight) values(k,lower(trim(v->>'carrier')),upper(trim(v->>'tracking')),(v->>'freight')::integer);
  update orders set carrier=lower(trim(v->>'carrier')),tracking=upper(trim(v->>'tracking')),freight=(v->>'freight')::integer,stage='Chờ ảnh' where id=k;
 when 'photo' then
  if o.stage<>'Chờ ảnh' or (v->>'checked') is distinct from 'true' or not exists(select from storage.objects where bucket_id='packing' and name=v->>'path' and split_part(name,'/',1)=k::text and owner_id=u.id::text) then raise exception 'Cần ảnh của đúng đơn và xác nhận kiểm tra'; end if;
  update orders set photo=v->>'path',photo_checked=true,stage='Chờ bàn giao' where id=k;
 when 'hand' then
  if o.stage not in ('Hẹn nhận','Chờ bàn giao') or payment_received(k)-coalesce((select sum(amount) from ledger where order_id=k and kind='refund'),0)<o.total then raise exception 'Chưa đủ tiền hoặc chưa sẵn sàng bàn giao'; end if;
  if o.mode<>'pickup' and (not o.photo_checked or o.freight is null or (o.delivery_method='carrier' and o.tracking is null)) then raise exception 'Thiếu ảnh, mã hoặc cước'; end if;
  if not o.stock_out then
   update inventory set amount=amount-o.qty where item='Sách';
   insert into movements(item,delta,reason,order_id) values('Sách',-o.qty,'Bàn giao',k);
  end if;
  update shipments set handed_at=now() where id=(select max(id) from shipments where order_id=k);
  update orders set stock_out=true,stage=case when mode='pickup' then 'Hoàn thành' else 'Đang giao' end,received=case when mode='pickup' then current_date else null end where id=k;
 when 'finish' then
  actual_received:=(v->>'received')::date;
  if o.stage<>'Đang giao' or actual_received is null or actual_received>current_date then raise exception 'Kiểm tra ngày khách nhận thực tế'; end if;
  update orders set stage='Hoàn thành',received=actual_received where id=k;
  update shipments set received_on=actual_received,outcome='Đã nhận' where id=(select max(id) from shipments where order_id=k);
 when 'issue' then
  if coalesce(trim(v->>'reason'),'')='' or nullif(v->>'due','') is null then raise exception 'Cần vấn đề và hạn xử lý'; end if;
  target:=coalesce(nullif(v->>'handler','')::uuid,u.id);
  insert into incidents(order_id,reason,handler,due) values(k,v->>'reason',target,(v->>'due')::date);
 else raise exception 'Thao tác không hợp lệ';
 end case;
end $$;

create or replace function resolve_case(case_id bigint,result text,saleable integer,damaged integer) returns void language plpgsql security definer set search_path=public as $$
declare i incidents; o orders;
begin
 -- Same lock order as other operations: order first, incident second.
 select * into i from incidents where id=case_id;
 select * into o from orders where id=i.order_id for update;
 select * into i from incidents where id=case_id for update;
 if o.id is null or not exists(select from members where id=auth.uid() and (coordinator or id=o.owner_id or id=i.handler)) or i.outcome is not null then raise exception 'Không có quyền hoặc sự cố đã kết thúc'; end if;
 case result
 when 'Đang hoàn' then
  if o.stage not in ('Đang giao','Hoàn thành') then raise exception 'Chưa có hàng đang giao'; end if;
  update orders set stage='Đang hoàn' where id=o.id;
  update incidents set status='Đang xử lý',notes='Đang chờ hàng về' where id=case_id;
 when 'Hoàn hàng' then
  if o.stage<>'Đang hoàn' or least(saleable,damaged)<0 or saleable+damaged<>o.qty or o.returned_saleable+o.returned_damaged>0 then raise exception 'Chỉ nhập hoàn khi hàng đã về; kiểm đếm đủ số đã xuất'; end if;
  update inventory set amount=amount+saleable where item='Sách';
  update inventory set amount=amount+damaged where item='Sách hỏng';
  insert into movements(item,delta,reason,order_id) values('Sách',saleable,'Nhập hoàn',o.id),('Sách hỏng',damaged,'Nhập hoàn',o.id);
  update orders set stage='Đã hoàn',returned_saleable=saleable,returned_damaged=damaged where id=o.id;
  update incidents set status='Đã giải quyết',outcome=result where id=case_id;
 when 'Giao lại' then
  if o.stage<>'Đang giao' then raise exception 'Chỉ giao lại kiện đang ở hãng; kiện đã về kho cần tạo đơn xử lý mới'; end if;
  update shipments set outcome='Giao lại' where id=(select max(id) from shipments where order_id=o.id);
  update orders set stage='Chờ xử lý',tracking=null,carrier=null,freight=null,photo=null,photo_checked=false,claimant=null where id=o.id;
  update incidents set status='Đã giải quyết',outcome=result where id=case_id;
 when 'Đã xử lý' then update incidents set status='Đã giải quyết',outcome=result where id=case_id;
 else raise exception 'Kết quả không hợp lệ'; end case;
end $$;

create function record_supply(entry jsonb) returns void language plpgsql security definer set search_path=public as $$
declare name text; incoming integer; outgoing integer;
begin
 if not exists(select from members where id=auth.uid() and (coordinator or stockkeeper)) then raise exception 'Cần quyền kho'; end if;
 name:=entry->>'item';incoming:=coalesce((entry->>'received')::integer,0);outgoing:=coalesce((entry->>'used')::integer,0);
 if name is null or name not in ('Hộp carton','Giấy chèn','Băng keo') or incoming<0 or outgoing<0 or (incoming>0)=(outgoing>0) then raise exception 'Ghi một lần nhập hoặc một lần dùng'; end if;
 if outgoing>0 and coalesce((entry->>'cost')::integer,0)<>0 then raise exception 'Chỉ ghi chi phí tại lần mua vật tư';end if;
 update inventory set amount=amount+incoming-outgoing where item=name;
 insert into supplies(item,unit,received,used,cost,note,actor) values(name,entry->>'unit',incoming,outgoing,coalesce((entry->>'cost')::integer,0),entry->>'note',auth.uid());
 insert into movements(item,delta,reason) values(name,incoming-outgoing,'Vật tư: '||coalesce(entry->>'note',''));
end $$;
create or replace function adjust_stock(product text,quantity integer,explanation text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not exists(select from members where id=auth.uid() and (coordinator or stockkeeper)) or coalesce(trim(explanation),'')='' or quantity=0 then raise exception 'Cần quyền kho, số lượng khác 0 và lý do'; end if;
 update inventory set amount=amount+quantity where item=product;
 if not found then raise exception 'Không tìm thấy mặt hàng'; end if;
 insert into movements(item,delta,reason) values(product,quantity,explanation);
end $$;

create function update_settings(values_json jsonb) returns void language plpgsql security definer set search_path=public as $$
begin
 if not is_coordinator() then raise exception 'Cần quyền điều phối'; end if;
 update workspace_settings set unit_price=(values_json->>'unit_price')::integer,shipping_fee=(values_json->>'shipping_fee')::integer,team_rate=(values_json->>'team_rate')::integer,fund_rate=nullif(values_json->>'fund_rate','')::numeric where id;
end $$;
create function allocate_fund(period text,amount bigint,reason text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not is_coordinator() then raise exception 'Chỉ điều phối duyệt khoản dành cho quỹ'; end if;
 if coalesce(trim(reason),'')='' then raise exception 'Cần ghi căn cứ duyệt'; end if;
 insert into fund_allocations(period,amount,reason,actor) values(period,amount,reason,auth.uid());
end $$;

create view order_summary with (security_invoker=true) as
select o.*,coalesce(p.paid,0)::bigint paid,coalesce(p.refunded,0)::bigint refunded,
(o.total-coalesce(p.paid,0))::bigint outstanding,
case when o.stage='Hoàn thành' then o.qty else 0 end eligible_qty,
case when o.stage='Hoàn thành' then o.qty::bigint*o.unit_price else 0 end book_revenue,
case when o.stage='Hoàn thành' then o.qty::bigint*o.team_rate else 0 end team_benefit,
coalesce(s.total_freight,0)::bigint total_freight
from orders o left join (select order_id,sum(amount) filter(where kind='payment') paid,sum(amount) filter(where kind='refund') refunded from ledger group by order_id) p on p.order_id=o.id
left join (select order_id,sum(freight) total_freight from shipments group by order_id) s on s.order_id=o.id;
-- The summary is for financial reconciliation; members read operational orders directly.
grant select on order_summary to authenticated;
create function close_period(start_day date,end_day date,note text) returns void language plpgsql security definer set search_path=public as $$
declare snapshot jsonb;
begin
 if not is_finance() or end_day<start_day or end_day>current_date or coalesce(trim(note),'')='' then raise exception 'Kiểm tra quyền, khoảng ngày và ghi chú đối soát'; end if;
 perform pg_advisory_xact_lock(20261219);
 if exists(select from reconciliation_periods where starts_on<=end_day and ends_on>=start_day) then raise exception 'Kỳ đã chốt hoặc bị chồng lấn'; end if;
 select jsonb_build_object('ledger',coalesce((select jsonb_agg(to_jsonb(l)) from ledger l where paid_on between start_day and end_day),'[]'::jsonb),'orders',coalesce((select jsonb_agg(to_jsonb(o)) from order_summary o where received between start_day and end_day),'[]'::jsonb),'settings',(select to_jsonb(s) from workspace_settings s where id)) into snapshot;
 insert into reconciliation_periods(starts_on,ends_on,snapshot,note,actor) values(start_day,end_day,snapshot,note,auth.uid());
end $$;

-- Explicit API privileges; business writes only through checked RPCs.
grant select on orders,members,inventory,movements,incidents,history,supplies,shipments to authenticated;
revoke execute on function payment_received(bigint),refresh_payment(bigint),snapshot_order() from public,anon,authenticated;
revoke execute on function record_money(jsonb),approve_refund(bigint,bigint,text),operate(bigint,text,jsonb),resolve_case(bigint,text,integer,integer),record_supply(jsonb),adjust_stock(text,integer,text),update_settings(jsonb),allocate_fund(text,bigint,text),close_period(date,date,text) from public,anon;
grant execute on function record_money(jsonb),approve_refund(bigint,bigint,text),operate(bigint,text,jsonb),resolve_case(bigint,text,integer,integer),record_supply(jsonb),adjust_stock(text,integer,text),update_settings(jsonb),allocate_fund(text,bigint,text),close_period(date,date,text) to authenticated;
-- Recompute real payment state from recorded ledger entries, never from a screenshot.
do $$ declare k bigint; begin for k in select id from orders loop perform refresh_payment(k);end loop;end $$;

create policy packing_delete_own on storage.objects for delete to authenticated using(bucket_id='packing' and owner_id=auth.uid()::text and exists(select from orders where id::text=split_part(name,'/',1) and stage='Chờ ảnh'));
