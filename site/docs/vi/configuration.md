---
title: Cấu hình
description: Biến môi trường, các tệp trên máy và dịch vụ nền.
group: reference
order: 5
---

## Biến môi trường {#environment}

| Biến | Tác dụng |
| --- | --- |
| `GEMINI_API_KEY` | Khoá API. Khoá lưu trong Cài đặt được ưu tiên hơn |
| `GEMINI_MODEL` | Model Gemini; mặc định là `gemini-4-live` |
| `XDG_CONFIG_HOME` | Nơi chứa cài đặt; mặc định là `~/.config` |
| `XDG_DATA_HOME` | Nơi chứa lịch sử; mặc định là `~/.local/share` |
| `SKYHAND_TRACE` | `0` thì không giữ [diễn biến](sessions.md#trace) của các phiên |
| `SKYHAND_SERVICE` | `1` thì ghi link vào `$XDG_RUNTIME_DIR/skyhand/url` thay vì in ra |

`GEMINI_API_KEY`, `GEMINI_MODEL` và `SKYHAND_TRACE` cũng có thể nằm trong tệp `.env` ở thư mục mà máy chủ khởi động: thư mục mã nguồn với `make run`, `~/.config/skyhand` với ứng dụng. Biến môi trường được ưu tiên hơn tệp đó.

Địa chỉ (`127.0.0.1`), cổng (8765) và các giới hạn thao tác cố định trong mã.

## Các tệp {#files}

| Tệp | Nội dung |
| --- | --- |
| `~/.config/skyhand/.env` | Khoá API lưu trong Cài đặt |
| `~/.config/skyhand/settings.json` | Mức quyền: `{"level": "ask", "signature": "…"}` |
| `~/.config/skyhand/settings.key` | Khoá ngẫu nhiên dùng để ký mức |
| `~/.config/skyhand/idle.json`, `idle.key` | Phiên bị bỏ quên kết thúc sau bao nhiêu phút, cũng được ký như vậy; nội dung khác tính là 5 |
| `~/.config/skyhand/language` | `en` hoặc `vi`; nội dung khác tính là `en` |
| `~/.config/skyhand/electron/` | Dữ liệu của cửa sổ ứng dụng |
| `~/.local/share/skyhand/history.db` | Lịch sử và diễn biến: SQLite, không mã hoá |

Khi không có cả `settings.json` lẫn `settings.key`, mức là Cần thiết. Để đặt mức từ thư mục mã nguồn, chạy lệnh này rồi khởi động lại Skyhand:

```sh Đặt mức quyền
uv run python -c "import os; from skyhand.config import save_level, settings_path; save_level(settings_path(os.environ), 'ask')"
```

## Dịch vụ nền {#service}

`make setup` in ra các lệnh cài `deploy/skyhand.service` thành dịch vụ systemd của người dùng. Ứng dụng và dịch vụ không chạy cùng lúc được: cả hai dùng cổng 8765.

```sh Mở và theo dõi dịch vụ
make open
journalctl --user -u skyhand
```

Nếu trình duyệt không đọc được tệp mà `make open` đưa cho, như có thể xảy ra với Flatpak hay Snap, hãy chép link từ `$XDG_RUNTIME_DIR/skyhand/url`.
