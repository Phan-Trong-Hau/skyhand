---
title: Xử lý sự cố
description: Các lỗi thường gặp và cách sửa.
group: help
order: 1
was: trouble
---

Trước hết hãy chạy [lệnh kiểm tra](install.md#doctor).

| Bạn thấy | Cách xử lý |
| --- | --- |
| “Skyhand cần thêm một bước” | Chạy các lệnh nó hiện rồi bấm **Thử lại**. Các lệnh cũng được in ra terminal. |
| Không dùng được `/dev/uinput` dù đã có luật | Khởi động lại máy. |
| “Cổng 8765 đang được dùng” | Một Skyhand khác đang chạy. Nếu đó là dịch vụ nền: `systemctl --user stop skyhand`. |
| AppImage báo không dùng được sandbox của Chromium | Cài gói .deb. |
| Thiếu khoá API, hoặc Gemini từ chối khoá | Kết thúc phiên, đợi vài giây rồi dán khoá trong **Cài đặt**. |
| Đã hết hạn mức miễn phí của Gemini | Thử lại sau. |
| Không bật được điều khiển vì có màn hình thứ hai | Chỉ để lại một màn hình, hoặc dùng ứng dụng trên COSMIC, với các màn hình xếp cạnh nhau hoặc chồng lên nhau. |
| Điều khiển tắt khi cắm hoặc rút màn hình | Bật lại. |
| Skyhand không gõ phím | Nó không biết cửa sổ nào đang được chọn. Hãy chắc rằng đây là phiên Wayland. |
| Nó báo không khởi động được ứng dụng | Hãy tự mở. Skyhand mở ứng dụng bằng `systemd-run --user`, cần systemd 254 trở lên. |
| Nó không bấm vào chỗ có video đang chạy | Tạm dừng video, hoặc tự bấm. |
| Nó nghe thấy giọng của chính nó | Đeo tai nghe. |
| `make setup` báo Node.js không hợp | Cài Node.js 22.22.2+, 24.15+ hoặc 26+. |
| `make package` lỗi vì `/dev/uinput` thiếu hoặc không ghi được | Gói đã dựng xong, chỉ bước kiểm tra là lỗi. Thêm `CHECK_FLAGS=--without-input`. |

Vẫn chưa được? [Mở một issue]({{repo}}/issues) kèm kết quả kiểm tra. Đừng bao giờ gửi khoá API hay link mà Skyhand in ra.
