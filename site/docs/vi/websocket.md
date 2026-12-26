---
title: Giao thức WebSocket
description: Các thông điệp giữa trang và máy chủ trên /ws.
group: reference
order: 4
---

`ws://127.0.0.1:8765/ws?token=…` mở một phiên với Gemini. Thêm `&screen=server` để máy chủ chụp màn hình. `Origin` phải là của chính trang.

Các kiểu nằm trong `web/src/lib/protocol.ts`, khớp với `src/skyhand/protocol.py`.

## Từ trang: JSON {#client-json}

Thông điệp sai dạng bị bỏ qua mà không có trả lời.

| Thông điệp | Ý nghĩa |
| --- | --- |
| `{"type": "arm"}` | Bật điều khiển |
| `{"type": "arm", "stops": 0}` | Tự bật lúc bắt đầu, chỉ ở mức Toàn quyền; bị từ chối nếu đã có STOP từ khi đọc `stops` |
| `{"type": "stop", "by": "button"}` | Tắt điều khiển. `by` không bắt buộc: `button`, `switch`, `esc` hoặc `monitor` |
| `{"type": "pause"}`, `{"type": "resume"}` | Tắt điều khiển khi người dùng chọn mức, rồi bật lại trừ khi có thứ khác đã dừng nó |
| `{"type": "confirm", "id": "…", "allow": true}` | Trả lời một yêu cầu |
| `{"type": "text", "text": "…"}` | Tin đã gõ, tối đa 2.000 ký tự |
| `{"type": "mic", "on": true}`, `{"type": "speaker", "on": true}` | Xin bật hoặc tắt micro hay loa |

## Từ trang: nhị phân {#client-binary}

Một byte thẻ, rồi tới nội dung.

| Thẻ | Nội dung |
| --- | --- |
| 1 | Tiếng: PCM, 16 kHz, mono, 16-bit có dấu little-endian; tối đa 32.000 byte |
| 2 | Hình màn hình, JPEG |
| 3 | Bản xám của hình kế tiếp, 384×216, mỗi điểm một byte; gửi trước hình đó |
| 4 | Rỗng: xin máy chủ một hình, khi có `screen=server` |

## Từ máy chủ {#server}

Thông điệp nhị phân là giọng của Gemini: PCM, 24 kHz, mono, 16-bit. Thông điệp JSON có `type`:

| Loại | Trường |
| --- | --- |
| `status` | `state` (`connecting`, `connected`, `reconnecting`, `error`), `detail` |
| `transcript` | `who` (`user`, `model`), `text`, một mẩu lời nói; `typed` khi là cả một tin đã gõ |
| `turn_complete`, `interrupted` | không có |
| `acting` | `value`: một thao tác bắt đầu hoặc đã xong |
| `action` | `id`, `name`, `args`, `result` (`{"ok": true}` hoặc `{"error": "…"}`); với `open_app` còn có `window` |
| `confirm_request` | `id`, `name`, `args`, `code`, `voice`; có khi thêm `typed`, `typed_before`, `typed_edited`, `frame`, `jpeg` |
| `confirm_voice` | `id`, `state`: `off` (chỉ còn duyệt được bằng nút) hoặc `repeat` |
| `confirm_closed` | `id`, `allowed` |
| `confirm_done` | `id`: đã hết thời gian chờ sau khi bấm Cho phép |
| `armed` | `value`: điều khiển có đang bật không; `by` (`idle`, `suspend`, `lock`) nếu một phiên tự kết thúc đã tắt nó, hoặc `monitor` nếu các màn hình thay đổi |
| `session_ended` | `reason` (`idle`, `suspend`, `lock`), `minutes`: phiên đã [tự kết thúc](sessions.md#idle) |
| `level` | `level` |
| `mic_answer`, `speaker_answer` | `on`, `allowed` |
| `text_refused` | `reason`: `busy` hoặc `echo` |
| `screen` | `watching`, `many` (có nhiều màn hình mà không phân biệt được) |
| `stop_button` | `shown`: nút STOP có trên màn hình không |
| `warning` | `code`: `history`, `windows`, `lock` (không nhận ra được khi màn hình khoá) hoặc `monitors` (các màn hình thay đổi nên điều khiển đã tắt) |

## Giới hạn và mã đóng {#close}

Một thông điệp tối đa 1 MiB.

| Mã | Lý do |
| --- | --- |
| 1008 | Sai host, origin hoặc token; bị từ chối trước khi nâng cấp |
| 1009 | Thông điệp quá lớn |
| 1011 | Lỗi bên trong |
| 1013 | Đang có trang khác kết nối |
