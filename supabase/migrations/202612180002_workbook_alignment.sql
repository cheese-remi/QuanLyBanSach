-- Workbook-aligned operational and reconciliation fields.
alter table orders add column if not exists internal_code text unique;
alter table orders add column if not exists payment_status text not null default 'Chờ xác minh';
alter table orders add column if not exists channel text not null default 'Nhập tay';
alter table orders add column if not exists area text;
alter table orders add column if not exists refund_amount integer not null default 0 check(refund_amount>=0);
alter table orders add column if not exists issue_note text;
update orders set internal_code='F-'||id where internal_code is null;
alter table orders alter column internal_code set not null;
create table if not exists payments(id bigint generated always as identity primary key, order_id bigint not null references orders, paid_on date not null, amount integer not null check(amount>0), transaction_code text not null unique, confirmed_by uuid not null references members, evidence text, note text, status text not null default 'Đã ghi nhận' check(status in ('Đã ghi nhận','Chờ xác minh','Thiếu tiền','Tiền dư','Trùng giao dịch')), at timestamptz not null default now());
create table if not exists expenses(id bigint generated always as identity primary key, spent_on date not null, transaction_code text not null unique, order_id bigint references orders, description text not null, amount integer not null check(amount>0), evidence text, note text, actor uuid not null default auth.uid() references members, at timestamptz not null default now());
create table if not exists supplies(id bigint generated always as identity primary key, item text not null, unit text not null, received integer not null default 0 check(received>=0), used integer not null default 0 check(used>=0), cost integer not null default 0 check(cost>=0), note text, actor uuid default auth.uid() references members, at timestamptz default now());
alter table payments enable row level security; alter table expenses enable row level security; alter table supplies enable row level security;
create policy payment_read on payments for select using(active_member()); create policy expense_read on expenses for select using(active_member()); create policy supplies_read on supplies for select using(active_member());
