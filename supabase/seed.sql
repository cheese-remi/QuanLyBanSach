update inventory set amount=100 where item='Sách';
insert into movements(item,delta,reason) values('Sách',100,'Tồn đầu thử nghiệm');
insert into orders(response_id,recipient,phone,qty,mode,address) values('demo-an','An','0900000000',2,'carrier','Đà Nẵng'),('demo-pickup','Khách thử','0900000001',2,'pickup',null);
