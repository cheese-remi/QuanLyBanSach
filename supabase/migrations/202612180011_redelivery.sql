-- A carrier retry uses the parcel and tracking already at the carrier.
-- Replacements from our warehouse require a separate order/stock event.
create or replace function resolve_case(case_id bigint,result text,saleable integer,damaged integer) returns void language plpgsql security definer set search_path=public as $$
declare i incidents; o orders;
begin
 select * into i from incidents where id=case_id;
 select * into o from orders where id=i.order_id for update;
 select * into i from incidents where id=case_id for update;
 if o.id is null or not exists(select from members where id=auth.uid() and (coordinator or id=o.owner_id or id=i.handler)) or i.outcome is not null then raise exception 'Không có quyền hoặc sự cố đã kết thúc';end if;
 case result
 when 'Đang hoàn' then
  if o.stage not in ('Đang giao','Hoàn thành') then raise exception 'Chưa có hàng đang giao';end if;
  update orders set stage='Đang hoàn' where id=o.id;
  update incidents set status='Đang xử lý',notes='Đang chờ hàng về' where id=case_id;
 when 'Hoàn hàng' then
  if o.stage<>'Đang hoàn' or saleable is null or damaged is null or least(saleable,damaged)<0 or saleable+damaged<>o.qty or o.returned_saleable+o.returned_damaged>0 then raise exception 'Chỉ nhập hoàn khi hàng đã về; kiểm đếm đủ số đã xuất';end if;
  update inventory set amount=amount+saleable where item='Sách';
  update inventory set amount=amount+damaged where item='Sách hỏng';
  insert into movements(item,delta,reason,order_id) values('Sách',saleable,'Nhập hoàn',o.id),('Sách hỏng',damaged,'Nhập hoàn',o.id);
  update orders set stage='Đã hoàn',returned_saleable=saleable,returned_damaged=damaged where id=o.id;
  update incidents set status='Đã giải quyết',outcome=result where id=case_id;
 when 'Giao lại' then
  if o.stage<>'Đang giao' then raise exception 'Chỉ yêu cầu giao lại kiện đang ở hãng';end if;
  update shipments set outcome='Đã yêu cầu hãng giao lại' where id=(select max(id) from shipments where order_id=o.id);
  update incidents set status='Đã giải quyết',outcome=result,notes='Đã xác nhận với hãng giao lại trên mã hiện có; tiếp tục theo dõi đến khi khách nhận' where id=case_id;
 when 'Đã xử lý' then update incidents set status='Đã giải quyết',outcome=result where id=case_id;
 else raise exception 'Kết quả không hợp lệ';end case;
end $$;
