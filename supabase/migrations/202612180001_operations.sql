create table members(id uuid primary key references auth.users, name text not null, coordinator boolean default false, cashier boolean default false, route text unique);
create table orders(id bigint generated always as identity primary key, response_id text unique, recipient text not null check(trim(recipient)<>''), phone text not null check(trim(phone)<>''), qty integer not null check(qty>0), mode text not null check(mode in ('pickup','local','carrier')), address text, proof text, owner_id uuid references members, claimant uuid references members, stage text not null default 'Chờ tiền', carrier text, tracking text, freight integer check(freight>=0), photo text, received date, total bigint generated always as (qty::bigint*170000+case when mode='pickup' then 0 else 15000 end) stored, check(mode='pickup' or coalesce(trim(address),'')<>''), unique(carrier,tracking));
create table inventory(item text primary key, amount integer not null check(amount>=0));
insert into inventory values ('Sách',0),('Sách hỏng',0),('Hộp carton',0),('Giấy chèn',0),('Băng keo',0);
create table movements(id bigint generated always as identity primary key,item text references inventory, delta integer not null, reason text not null, order_id bigint references orders, actor uuid default auth.uid(), at timestamptz default now());
create table history(id bigint generated always as identity primary key, order_id bigint references orders, actor uuid default auth.uid(), at timestamptz default now(), changes jsonb);
create table incidents(id bigint generated always as identity primary key, order_id bigint references orders, reason text not null, handler uuid references members, due date not null, outcome text);
create function allowed(o orders) returns boolean language sql stable as $$ select exists(select from members where id=auth.uid() and (coordinator or id=o.owner_id)) $$;
alter table members enable row level security;
create function active_member() returns boolean language sql stable security definer set search_path=public as $$ select exists(select from members where id=auth.uid()) $$;
create policy roster on members for select using(active_member());
alter table orders enable row level security;
create policy assigned on orders for select using(allowed(orders));
alter table history enable row level security;
alter table incidents enable row level security;
alter table inventory enable row level security;
alter table movements enable row level security;
create policy event_read on history for select using(exists(select from orders where id=order_id));
create policy case_read on incidents for select using(exists(select from orders where id=order_id));
create policy stock_read on inventory for select using(active_member());
create policy movement_read on movements for select using(active_member());
create function audit_order() returns trigger language plpgsql set search_path=public security definer as $$ begin insert into history(order_id,changes) values(new.id,to_jsonb(new)); return new; end $$;
create trigger audit after insert or update on orders for each row execute function audit_order();
create function intake(r text,n text,p text,q integer,m text,a text,proof_url text default null) returns bigint language plpgsql security definer set search_path=public as $$ declare k bigint; begin
if r is not null and auth.role()<>'service_role' or r is null and not active_member() then raise exception 'Không có quyền'; end if;
insert into orders(response_id,recipient,phone,qty,mode,address,proof,owner_id) values(r,n,p,q,m,a,proof_url,(select id from members where route=case when m='carrier' then 'carrier' else 'local' end)) on conflict(response_id) do nothing returning id into k;
return coalesce(k,(select id from orders where response_id=r)); end $$;
create function operate(k bigint, action text, v jsonb default '{}') returns void language plpgsql security definer set search_path=public as $$ declare o orders; u members; begin
select * into o from orders where id=k for update; select * into u from members where id=auth.uid(); if o.id is null or not allowed(o) then raise exception 'Không có quyền'; end if;
case
when action='assign' and u.coordinator then update orders set owner_id=(v->>'owner')::uuid,claimant=null where id=k;
when action='pay' and u.cashier and o.stage='Chờ tiền' then update orders set stage=case when mode='pickup' then 'Hẹn nhận' else 'Chờ xử lý' end where id=k;
when action='claim' and o.stage='Chờ xử lý' then update orders set claimant=u.id,stage=case when mode='carrier' then 'Tra hãng trước khi đặt' else 'Chờ ảnh' end where id=k;
when action='label' and o.stage='Tra hãng trước khi đặt' and o.claimant=u.id and trim(v->>'carrier')<>'' and trim(v->>'tracking')<>'' and v->>'freight' is not null then update orders set carrier=lower(trim(v->>'carrier')), tracking=upper(trim(v->>'tracking')),freight=(v->>'freight')::integer,stage='Chờ ảnh' where id=k;
when action='photo' and o.stage='Chờ ảnh' and exists(select from storage.objects where bucket_id='packing' and name=v->>'path' and split_part(name,'/',1)=k::text and owner_id=u.id::text) then update orders set photo=v->>'path',stage='Chờ bàn giao',freight=coalesce((v->>'freight')::integer,freight) where id=k;
when action='hand' and o.stage in ('Hẹn nhận','Chờ bàn giao') then update inventory set amount=amount-o.qty where item='Sách'; insert into movements(item,delta,reason,order_id) values('Sách',-o.qty,'Bàn giao',k); update orders set stage=case when mode='pickup' then 'Hoàn thành' else 'Đang giao' end, received=case when mode='pickup' then current_date end where id=k;
when action='finish' and o.stage='Đang giao' then update orders set stage='Hoàn thành',received=current_date where id=k;
when action='issue' then insert into incidents(order_id,reason,handler,due) values(k,v->>'reason',u.id,(v->>'due')::date);
else raise exception 'Kiểm tra quyền và bước hiện tại'; end case; end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('packing','packing',false,8388608,array['image/jpeg','image/png','image/webp']);
create policy packing_insert on storage.objects for insert to authenticated with check(bucket_id='packing' and exists(select from orders where id::text=split_part(name,'/',1) and stage='Chờ ảnh'));
create policy packing_read on storage.objects for select to authenticated using(bucket_id='packing' and exists(select from orders where id::text=split_part(name,'/',1)));
create function adjust_stock(product text, quantity integer, explanation text) returns void language plpgsql security definer set search_path=public as $$ begin
if not exists(select from members where id=auth.uid() and coordinator) or trim(explanation)='' then raise exception 'Kiểm tra quyền và lý do'; end if;
update inventory set amount=amount+quantity where item=product;
insert into movements(item,delta,reason) values(product,quantity,explanation); end $$;
create function resolve_case(case_id bigint,result text,saleable integer,damaged integer) returns void language plpgsql security definer set search_path=public as $$ declare i incidents; o orders; begin
select * into i from incidents where id=case_id for update;
select * into o from orders where id=i.order_id for update;
if not allowed(o) or i.outcome is not null or result not in ('Giao lại','Hoàn hàng','Đã xử lý') then raise exception 'Kiểm tra sự cố'; end if;
if result='Hoàn hàng' then
if o.stage not in ('Đang giao','Hoàn thành') or least(saleable,damaged)<0 or saleable+damaged>o.qty then raise exception 'Kiểm tra kiện hoàn'; end if;
update inventory set amount=amount+saleable where item='Sách'; update inventory set amount=amount+damaged where item='Sách hỏng';
insert into movements(item,delta,reason,order_id) values('Sách',saleable,result,o.id),('Sách hỏng',damaged,result,o.id);
update orders set stage='Đã hoàn' where id=o.id;
end if;
update incidents set outcome=result where id=case_id; end $$;

