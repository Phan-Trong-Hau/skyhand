---
title: Bố cục dự án
description: Thư mục nào, tệp nào làm việc gì.
group: reference
order: 7
---

| Thư mục | Là gì |
| --- | --- |
| `src/skyhand/` | Máy chủ, viết bằng Python |
| `web/` | Trang: React, TypeScript, Tailwind |
| `desktop/` | Ứng dụng Electron |
| `site/` | Trang web này; tài liệu nằm trong `site/docs/` |
| `docs/design/` | `DESIGN.md`, và `tokens.css` chứa mọi màu |
| `packaging/` | Cấu hình PyInstaller, bước kiểm tra gói, script phát hành |
| `scripts/`, `eval/` | Chuẩn bị, kiểm tra, và đánh giá: các việc, các lần chạy và báo cáo |
| `tests/` | Kiểm thử Python; phần còn lại ở `web/src/`, `desktop/test/` và `site/` |

## Các tệp của máy chủ {#server-files}

| Tệp | Việc |
| --- | --- |
| `live.py` | Phiên Gemini, việc duyệt và kiểm tra cú bấm |
| `tools.py` | Các công cụ, tham số của chúng, và cổng mà mọi lệnh gọi phải qua |
| `safety.py` | STOP, mức quyền, phím bị chặn, giới hạn thao tác |
| `input.py` | Chuột và bàn phím ảo |
| `apps.py` | Tìm và mở ứng dụng đã cài |
| `server.py`, `protocol.py` | HTTP và WebSocket |
| `frames.py` | So sánh hình |
| `wayland.py`, `screen.py` | Chụp màn hình |
| `monitors.py` | Các màn hình xếp ra sao, và màn hình nào có con trỏ |
| `windows.py` | Cửa sổ nào đang được chọn; thu nhỏ cửa sổ của Skyhand |
| `stop_button.py` | Nút STOP trên màn hình |
| `lock.py` | Nhận ra màn hình đã khoá |
| `language.py` | Hai ngôn ngữ và các từ dùng để duyệt |
| `history.py`, `config.py` | Các tệp trên máy |
| `trace.py`, `usage.py`, `stats.py` | Diễn biến của phiên thành các bản ghi; số token đã dùng; các con số tính từ đó |
| `logging.py` | Một dòng log cho mỗi sự kiện, không có nội dung |
