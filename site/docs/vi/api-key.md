---
title: Khoá API
description: Tạo khoá API Gemini và thêm vào Cài đặt.
group: begin
order: 3
was: key
---

1. Tạo khoá ở [Google AI Studio](https://aistudio.google.com/apikey).
2. Mở **Cài đặt**, nút bánh răng ở góc trên bên phải.
3. Dán khoá rồi bấm **Lưu khoá**. Phiên sau sẽ dùng khoá này.

Khoá nằm trong `~/.config/skyhand/.env`, chỉ tài khoản của bạn đọc được. Trang không bao giờ nhận lại khoá.

Không đổi khoá được khi đang có phiên và trong 2 giây sau đó, để AI không tự đổi. Một lệnh sửa thẳng tệp đó thì vẫn đổi được.

## Khi chạy từ mã nguồn {#model}

Bạn cũng có thể chép `.env.example` thành `.env` trong thư mục mã nguồn rồi điền `GEMINI_API_KEY`. Xem [Cấu hình](configuration.md#environment) để biết khoá nào được ưu tiên và cách chọn model khác.
