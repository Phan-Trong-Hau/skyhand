---
title: Riêng tư
description: Những gì được gửi tới Google, khi nào màn hình bị xem, và những gì ở lại trên máy.
group: use
order: 6
was: privacy
---

> Giọng nói và màn hình của bạn được gửi tới Google. Với gói miễn phí, Google dùng chúng để cải thiện sản phẩm.

## Những gì gửi tới Gemini {#sent}

- giọng nói của bạn, khi micro bật trong phiên;
- hình toàn màn hình trong phiên: khi màn hình đã đổi, tối đa một hình mỗi giây, và thêm một hình ngay sau mỗi thao tác và khi bạn bắt đầu nói hoặc gửi tin nhắn;
- trước phần lớn cú bấm, hình mới nhất thêm một lần nữa, cùng chỗ sắp bấm được phóng to và thứ cần bấm, tới một model Gemini thứ hai;
- tin nhắn bạn gõ;
- trên COSMIC, tên và tiêu đề cửa sổ đang dùng, sau mỗi thao tác;
- tên của tối đa 8 ứng dụng đã cài, khi tên mà nó muốn mở khớp nhiều ứng dụng.

Trước khi bắt đầu, hãy đóng trình quản lý mật khẩu, tệp bí mật và các cuộc trò chuyện riêng.

## Khi nào màn hình bị xem {#watching}

Trong ứng dụng trên COSMIC: từ lúc bấm Bắt đầu tới khi phiên kết thúc; phiên cũng [tự kết thúc](sessions.md#idle) khi bạn đi vắng. Không có hộp thoại nào; cửa sổ hiện “Đang xem màn hình”.

Trên hệ khác, màn hình có thể vẫn được chia sẻ giữa các phiên, dù khi đó không hình nào được gửi. **Ngừng chia sẻ** để kết thúc việc đó.

## Những gì ở lại trên máy {#kept}

Khoá API, cài đặt, lịch sử và diễn biến của các phiên. Chương trình khác chạy dưới tài khoản của bạn đọc được chúng.

## Trong diễn biến có gì {#trace}

- chỉ dẫn và các công cụ mà model được giao, cùng các ghi chú Skyhand gửi cho nó trong phiên;
- từng lệnh gọi công cụ: tham số, tức là cả chữ mà nó đã gõ, bạn có duyệt không, và câu trả lời mà model nhận được, kèm **tên và tiêu đề cửa sổ đang dùng**;
- thời lượng, kích thước, số token mà Google báo, và vì sao mất kết nối.

Trong đó không có tiếng, không có hình, không có khoá API và mã truy cập. Nó không bao giờ rời máy bạn: không có đoạn mã nào gửi nó đi đâu.

Diễn biến nằm trong cùng tệp không mã hoá với [lịch sử](sessions.md#history). Nó bị xoá sau 30 ngày, khi phiên kế tiếp bắt đầu, hoặc cùng với phiên của nó. `SKYHAND_TRACE=0` thì từ đó [không giữ gì](configuration.md#environment).

> Nếu mở lịch sử trong lúc có phiên, nó nằm trên màn hình được gửi tới Google.
