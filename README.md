# Vận hành đơn sách Bảo Ngọc & Team

## Supabase Cloud và Vercel

1. Tạo project thử trên Supabase Cloud. Trong SQL Editor, chạy toàn bộ tệp `supabase/migrations/202612180001_operations.sql` một lần trên project mới. Nếu muốn dùng hai đơn mẫu và tồn đầu 100, chạy tiếp `supabase/seed.sql` một lần trên project thử.
2. Trong Authentication → Sign In / Providers, bật Email và tắt đăng ký công khai. Tạo thành viên theo phần bên dưới.
3. Trên Vercel, import repository và chọn preset Next.js. Trong Environment Variables, đặt `NEXT_PUBLIC_SUPABASE_URL` bằng Project URL, `NEXT_PUBLIC_SUPABASE_ANON_KEY` bằng publishable key hoặc anon key, `SUPABASE_SERVICE_ROLE_KEY` bằng secret key hoặc service_role key từ cùng project. Đặt `FORM_SECRET` bằng một bí mật ngẫu nhiên dùng chung với Apps Script. Chỉ hai biến có tiền tố NEXT_PUBLIC được đưa ra trình duyệt.
4. Chọn môi trường Vercel tương ứng cho các biến, triển khai rồi mở URL của deployment để đăng nhập. Sau khi đổi biến, triển khai lại. Để thử trước, dùng project Supabase dành cho thử nghiệm và kết nối Form bản sao.

## Tài khoản thử

Trong Supabase Dashboard → Authentication → Users → Add user, tạo hai email giả cùng mật khẩu tự chọn, xác nhận email. Chạy trong SQL Editor:

```sql
insert into members(id,name,coordinator,cashier,route)
select id,'Bảo Ngọc',true,true,'local' from auth.users where email='ngoc@example.test';
insert into members(id,name,route)
select id,'Duy Anh','carrier' from auth.users where email='duy@example.test';
update orders set owner_id=(select id from members where route=case when orders.mode='carrier' then 'carrier' else 'local' end) where owner_id is null;
```

Đăng nhập bằng email trên và mật khẩu vừa tạo. Seed local có An và khách đến lấy, tồn đầu 100. Dùng tài khoản điều phối mở Tổng quan để xác nhận tiền trên đơn An.

## Google Form

Trên bản sao Form thử nghiệm, mở Apps Script và thêm examples/form.gs. Sửa tên câu hỏi và lựa chọn hình thức nhận khớp Form. Trong Script Properties đặt ENDPOINT bằng URL HTTPS của môi trường thử có đuôi /api/form và FORM_SECRET trùng phía máy chủ. Thêm trigger From form / On form submit gọi receiveOrder. Apps Script cần endpoint truy cập được từ Internet. Gửi lại cùng phản hồi rồi kiểm tra Tổng quan chỉ có một mã đơn. Giữ quyền Drive riêng tư khi lưu tham chiếu minh chứng. Form và Sheets thật chưa được kết nối.
