---
title: HTTP API
description: Mọi endpoint của máy chủ trên máy, kèm quy tắc truy cập và câu trả lời.
group: reference
order: 3
---

Máy chủ nghe ở `http://127.0.0.1:8765`. Cổng này cố định. API được làm cho trang của chính Skyhand: không hứa là ổn định.

## Truy cập {#access-rules}

- `Host` phải là `127.0.0.1:8765` hoặc `localhost:8765`, nếu không thì nhận 400.
- Endpoint ghi “có” ở cột token cần header `X-Skyhand-Token`, nếu không thì nhận 401. Token là phần sau `#` trong link mà Skyhand in ra.
- `Origin` lạ nhận 403.
- Lỗi có dạng `{"ok": false}`.

## Endpoint {#endpoints}

| Yêu cầu | Token | Trả lời |
| --- | --- | --- |
| `GET /healthz` | không | `{"ok": true}` |
| `POST /api/stop` | không | Tắt điều khiển. `{"ok": true}` |
| `GET /api/level` | có | `{"level": "needed", "stops": 0}`; `stops` đếm số lần người dùng đã bấm STOP |
| `PUT /api/level` | có | Body `{"level": "ask"}`, `needed` hoặc `full`. `{"level": "ask", "saved": true}`; 409 nếu lúc này không nâng được |
| `GET /api/key` | có | `{"set": true, "locked": false}`; không bao giờ có khoá |
| `PUT /api/key` | có | Body `{"key": "…"}`. `{"set": true}`; 409 khi đang khoá, 503 nếu không lưu được |
| `GET /api/hearing` | có | `{"hearing": "any"}`: người dùng nói ngôn ngữ nào: any, vi hoặc en |
| `PUT /api/hearing` | có | Body `{"hearing": "vi"}`. 409 khi đang có phiên, 503 nếu không lưu được |
| `GET /api/idle` | có | `{"minutes": 5}`: phiên bị bỏ quên kết thúc sau bao lâu; 0 là không bao giờ |
| `PUT /api/idle` | có | Body `{"minutes": 10}`: 2, 5, 10, 30 hoặc 0. 409 khi đang có phiên hoặc trong 2 giây sau đó, 503 nếu không lưu được |
| `GET /api/language` | có | `{"language": "en"}` |
| `POST /api/language` | có | Body `{"language": "vi"}` hoặc `en`. 409 khi đang có phiên, 503 nếu không lưu được |
| `GET /api/screen` | có | `{"server": true}` nếu máy chủ chụp được màn hình |
| `POST /api/show` | có | Đưa cửa sổ Skyhand lên. `{"ok": true}` |
| `GET /api/sessions` | có | `{"sessions": […]}`, 100 phiên mới nhất: `id`, `started_at`, `ended_at`, `title`, `count` |
| `GET /api/sessions/{id}` | có | `{"id": 1, "entries": […]}`: `at`, `kind`, `data`; 404 nếu không có |
| `GET /api/sessions/{id}/trace` | có | `{"id": 1, "trace": […]}`: `at`, `kind`, `data`, cũ nhất trước; rỗng nếu không lưu gì, 404 nếu không có phiên |
| `GET /api/stats` | có | Các con số từ diễn biến của các phiên: kết nối, lượt nói, lệnh gọi theo công cụ, việc duyệt, từng ngày. `?days=7`: từ 1 đến 30, mặc định 30. `tokens` và `cost_usd` là `null` khi chưa đo được |
| `DELETE /api/sessions/{id}` | có | `{"ok": true}`; 409 khi điều khiển đang bật, 404 nếu không có |
| `DELETE /api/sessions` | có | Xoá tất cả. 409 khi điều khiển đang bật |

Body hoặc số ngày sai nhận 400. Không đọc được lịch sử thì nhận 503.

## Ví dụ {#example}

```sh Đọc mức quyền
curl -H "X-Skyhand-Token: $TOKEN" http://127.0.0.1:8765/api/level
```
