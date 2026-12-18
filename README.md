# Vận hành đơn sách Bảo Ngọc & Team

Next.js + Supabase. Team thao tác trên web; Google Form vẫn nhận đơn và giữ phản
hồi gốc trong Sheet đã liên kết. Hai file Sheet cũ được lưu để tham khảo, không
nhận dữ liệu vận hành từ web. Không tự nhập dữ liệu mẫu vào production.

## Chạy và kiểm tra

```bash
npm install
npm run dev
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

Sao chép `.env.example` thành `.env`, điền URL và API keys của cùng Supabase
project. `FORM_SECRET` là chuỗi ngẫu nhiên dùng chung với Apps Script. `DATABASE_URL`
là kết nối PostgreSQL Session pooler; mật khẩu trong URL cần percent-encode.
Không đưa service-role key, database URL hoặc Form secret vào biến NEXT_PUBLIC.

## Database và tài khoản

```bash
npm run db:status
npm run db:migrate
npm run test:db
```

Migration được ghi lịch sử và chỉ chạy bản còn thiếu. Nếu database đã có `orders`
nhưng không có lịch sử, script dừng để đối chiếu baseline. Môi trường hiện tại đã
được đối chiếu 001–002 trước khi ghi lịch sử; không chạy lại chúng thủ công.
Kiểm thử database dùng giao dịch rollback, không giữ tài khoản, đơn và chứng từ thử.

Trong Supabase Authentication, bật Email, tắt đăng ký công khai. Mời hoặc tạo tài
khoản thành viên, sau đó thêm ID tương ứng từ `auth.users` vào `public.members`.
Người điều phối đầu tiên cần `coordinator=true`. Điều phối có thể cấp quyền tài
chính, kho và tuyến mặc định cho thành viên khác tại **Cấu hình**. Không tự gỡ
quyền điều phối của chính mình. Những thành viên chỉ xử lý đơn được giao không
xem được sổ tài chính hoặc minh chứng chuyển khoản.

## Giao diện Workspace

Đăng nhập bằng tài khoản thành viên tại `/`. Giao diện chia điều hướng theo vai trò (sidebar trên desktop, thanh tab cuộn dưới cùng trên điện thoại):

- **Việc của tôi:** Danh sách đơn được giao đang cần xử lý kèm bộ đếm việc còn lại.
- **Tổng quan:** 4 chỉ số vận hành (tồn sách bán được, đơn còn việc, sự cố đang mở, sách đã giao thành công) và cụm **Cần chú ý** lọc nhanh theo trạng thái (`Chờ tiền`, `Chờ phân công`, `Tra hãng trước khi đặt`, `Chờ ảnh`).
- **Đơn hàng & Chi tiết đơn:** Tìm kiếm/lọc theo tiến độ; chi tiết đơn hiển thị thanh tiến độ 4 bước (nhận trực tiếp) hoặc 8 bước (giao tận nơi) kèm trạng thái hoàn hàng, ảnh đóng gói, sự cố, hoàn tiền và dòng thời gian lịch sử cập nhật.
- **Nhập đơn:** Tạo đơn từ tin nhắn; tìm SĐT trùng trước khi nhập, tự ẩn địa chỉ khi chọn nhận trực tiếp và hiển thị bảng tạm tính đơn theo cấu hình hiện hành.
- **Kiểm tra Form** *(điều phối)*: Theo dõi trạng thái đồng bộ gần nhất, ánh xạ câu hỏi theo ID, dải tóm tắt lọc nhanh (`Tất cả`, `Cần kiểm tra`, `Khách sửa phản hồi`, `Đã tạo đơn`) và đối chiếu thay đổi Trước/Sau khi khách sửa phản hồi.
- **Vận chuyển, Sự cố, Kho, Cước tham khảo:** Theo dõi các lần giao, xử lý sự cố/hàng hoàn, tồn kho/vật tư và tra cứu cước tham khảo.
- **Tài chính** *(điều phối/tài chính)* & **Cấu hình** *(điều phối)*: Sổ thu chi, Quỹ Mentoring, đối soát theo đơn, chốt kỳ, chỉnh giá/tỷ lệ, phân quyền thành viên và nhật ký quản trị.

## Luồng vận hành

1. **Tiếp nhận:** Form tự tạo đơn khi ánh xạ hợp lệ; phản hồi thiếu nằm ở Kiểm tra Form.
   Đơn tin nhắn cần tìm SĐT và xác nhận là lần mua mới trước khi nhập; thành viên
   thường tạo đơn xong sẽ thấy xác nhận mã đơn đã tạo và chờ điều phối phân công.
2. **Xác minh tiền:** Tài chính ghi từng giao dịch thật vào sổ. Một đơn có thể
   trả nhiều lần. Mã giao dịch được chuẩn hóa và chống trùng trong cùng tài khoản.
3. **Phân công:** Chỉ điều phối phân công đơn đủ tiền; chọn người và lịch hẹn.
4. **Vận đơn:** Nhận xử lý, chọn đặt hãng hoặc team tự giao. Tra lịch sử hãng,
   người gửi trả phí, COD 0đ; lưu mã và cước ngay sau khi đặt trên ứng dụng hãng.
5. **Đóng gói:** Chụp nhãn, đủ sách và hộp mở; xác nhận đã kiểm tra ảnh rồi bàn giao.
6. **Theo dõi:** Kho trừ một lần khi bàn giao. Ghi ngày khách thực nhận; khách đến
   lấy hoàn tất ngay khi trao sách. Mẫu thông báo cho khách chỉ sao chép, không tự gửi.
7. **Sự cố:** Ghi vấn đề, người theo dõi và hạn. Giao lại trên mã hiện có tiếp tục
   theo dõi tại hãng. Hàng hoàn chỉ nhập sau khi nhận về và kiểm đếm cả kiện;
   sách hỏng tách riêng. Hàng thay thế từ kho cần đơn mới để theo dõi xuất kho.
8. **Kho/vật tư:** Nhập tồn đầu, nhập sách hoặc điều chỉnh có lý do. Không nhập
   thêm phiếu xuất cho đơn đã bàn giao. Vật tư ghi từng lần mua/dùng; chi phí mua
   chỉ là tham khảo đến khi tài chính ghi khoản thực chi.
9. **Đối soát:** Theo dõi thu/chi, thiếu/dư từng đơn, cước các lần giao và quyền
   lợi team. Hoàn tiền cần điều phối duyệt, tài chính ghi thực chi, giữ khoản thu
   gốc. Chốt kỳ giữ nguyên snapshot; giao dịch bổ sung không sửa snapshot cũ.

Giá mặc định 170.000đ/quyển, phí giao 15.000đ/đơn, quyền lợi team 30.000đ/quyển đã
nhận thành công. Mỗi đơn lưu giá riêng; thay cấu hình chỉ ảnh hưởng đơn mới.
Doanh thu giao thành công khác tiền thực thu. Tỷ lệ quỹ để trống đến khi có quyết
định. Khoản dành cho quỹ và tiền đã chuyển được theo dõi riêng; chuyển quỹ không
vượt tổng đã duyệt.

Cước tham khảo được nhập từ file team cung cấp ngày 16–17/12/2026, kèm nguồn và
điều kiện. Các cước ban đầu là snapshot cho kiện mẫu 4 kg, không phải bảng tính
mọi khối lượng và không tự trở thành giá hãng thu thực tế.

## Kết nối Google Form

Đầu tiên triển khai web lên URL HTTPS có thể truy cập từ Internet. Trên Form bản
sao để thử, mở Apps Script và dán `examples/form.gs`. Trong Project Settings →
Script Properties, đặt:

- `ENDPOINT`: URL web kết thúc bằng `/api/form`.
- `FORM_SECRET`: trùng bí mật trên máy chủ.
- `START_AT`: mốc bắt đầu nhận dữ liệu mới, ISO 8601, ví dụ `2026-12-18T09:00:00+07:00`.

Chạy hàm `install` một lần và cấp quyền Forms, Drive, kết nối ngoài. Hàm tạo
trigger gửi Form và trigger đối chiếu mỗi 5 phút, đồng thời đồng bộ danh mục câu
hỏi. Chỉ quản lý các trigger của tích hợp này, không xóa trigger khác của team.

Vào **Kiểm tra Form** trên web, chọn Form và ánh xạ các câu hỏi theo ID: tên nhận,
SĐT nhận, số quyển, cách nhận, địa chỉ và minh chứng. Chọn các phần địa chỉ theo
thứ tự muốn ghép; ưu tiên câu hỏi địa chỉ đầy đủ nếu Form có sẵn. Ánh xạ mọi lựa
chọn cách nhận rồi lưu. Phản hồi cũ chưa có đơn có thể xử lý lại từng dòng.

Đổi tiêu đề hoặc thứ tự câu hỏi giữ nguyên ID không cần sửa ánh xạ. Xóa/tạo lại
câu hỏi hoặc đổi kiểu trả lời cần kiểm tra và chọn lại. Khi khách sửa phản hồi
đã tạo đơn, web giữ phiên bản cũ, đánh dấu cần kiểm tra và không ghi đè đơn;
**Kiểm tra Form** hiển thị đối chiếu từng trường (Trước/Sau) cùng lịch sử các
bản trước để điều phối kiểm tra, sửa đơn hoặc làm việc với hãng rồi xác nhận
đã đối chiếu.

Tác vụ định kỳ quét luân phiên tối đa 25 phản hồi/lượt từ START_AT; không mất
phản hồi cùng thời điểm gửi. Lỗi API/tải ảnh giữ tiến độ để thử lại lượt sau.
Việc phát hiện phản hồi sửa có độ trễ theo số phản hồi và chu kỳ quét.

Ảnh JPG/PNG/WebP tối đa 3 MB từ Form được sao chép vào bucket riêng tư. Tệp khác
hoặc lớn hơn giữ ở Drive gốc và cần người có quyền Drive kiểm tra. Ảnh đóng gói
upload trực tiếp trên web tối đa 8 MB. URL xem ảnh riêng tư có thời hạn ngắn.

Trước chuyển Form thật, gửi thử đơn nhận trực tiếp và giao tận nơi, thử gửi lại,
kiểm tra Sheet vẫn giữ phản hồi và web chỉ có một đơn. Chọn START_AT phù hợp để
bỏ qua dữ liệu mẫu. Chưa chạy install hoặc sửa Form/Sheet thật bằng thay đổi repo.

## Triển khai Vercel

Import repository với preset Next.js, cấu hình bốn biến URL/anon key/service key/
FORM_SECRET cho đúng môi trường. DATABASE_URL chỉ cần cho migration từ máy quản
trị, không cần đưa lên frontend. Sau khi đổi biến phải deploy lại.

Build dùng compiler API TypeScript được Next.js phiên bản hiện tại hỗ trợ; không
bỏ qua lỗi kiểu. Playwright dùng `.next-e2e` để không đụng thư mục build chính.
Unit test kiểm tra payload, xác thực Form, chuyển trạng thái/lịch hẹn/tông màu
trạng thái (`stageTone`) và tác vụ Apps Script; database test kiểm tra quy tắc,
ánh xạ Form và RLS; browser test dùng API giả lập để kiểm tra đầy đủ luồng và
tràn ngang desktop/điện thoại trên mọi màn hình.
Browser test không thay thế kiểm thử tích hợp Form thật và ứng dụng hãng.
