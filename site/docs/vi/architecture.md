---
title: Kiến trúc
description: Các tiến trình, đường đi của một thao tác, và các công cụ mà model gọi được.
group: reference
order: 1
---

```text Các tiến trình
page (web/), in the Electron app or a browser
  |  WebSocket /ws
server (src/skyhand/)  <-->  Gemini Live
  |-- /dev/uinput, wl-copy   mouse, keyboard, paste
  |-- Wayland socket         capture, active window, STOP
  `-- home folder            key, level, language, history, traces
```

- **Máy chủ**: Python, FastAPI, ở `127.0.0.1:8765`. Nó giữ phiên Gemini, việc duyệt và các thiết bị ảo, và phục vụ trang. Mỗi lúc chỉ một trang kết nối được.
- **Trang**: React. Trang phát và thu tiếng, hiện yêu cầu duyệt và xin hình. Trong trình duyệt, trang còn tự chụp màn hình.
- **Ứng dụng**: Electron. Nó chạy máy chủ như tiến trình con, đọc link từ đầu ra của máy chủ, và thêm cửa sổ cùng biểu tượng trên khay.

## Đường đi của một thao tác {#action}

1. Trang gửi tiếng thành từng đoạn khoảng 40 ms. Gemini chỉ nhận hình khi màn hình đã đổi, tối đa một hình mỗi giây; và cả hình hiện tại khi bạn bắt đầu nói hoặc gửi tin nhắn.
2. Gemini gọi một [công cụ](#tools). Các lệnh gọi chạy lần lượt.
3. `live.py` quyết định lệnh gọi có cần duyệt không (`_is_risky`) và hỏi qua trang.
4. Cửa sổ của Skyhand tránh ra. Trừ khi `control` là `large_labelled`, một model Gemini nhỏ xem chỗ quanh cú bấm được phóng to rồi dời điểm bấm vào đúng `target` (`aim.py`), trong một giới hạn. Nếu nó không tìm thấy đích, hoặc khoảng dời hay kích thước thứ tìm được không hợp lý, thì không bấm và Gemini chọn lại; lần thử thứ ba cho cùng đích ở cùng chỗ sẽ bấm đúng nơi Gemini chỉ. Không có câu trả lời (mỗi model trong hai model như vậy có 2,5 giây, model nào báo hết hạn mức thì được nghỉ một phút) thì điểm bấm giữ nguyên. Cú bấm cần một hình hiện tại; cú bấm đã duyệt còn cần đích không đổi.
5. `tools.py` kiểm tra tham số; `safety.py` kiểm tra phím bị chặn, điều khiển và giới hạn thao tác.
6. `input.py` gửi thao tác qua uinput, hoặc mở ứng dụng. Chữ được dán bằng `wl-copy` và Ctrl+V. STOP cắt ngang được.
7. Sau 0,2 đến 0,6 giây, kết quả quay lại cùng hình mới. Kết quả chỉ nói là đã gửi, không bao giờ nói là đã thành công.

## Công cụ {#tools}

Toạ độ là số nguyên từ 0 đến 1000 trên cả màn hình, tính từ góc trên bên trái.

| Công cụ | Tham số |
| --- | --- |
| `move` | `x`, `y` |
| `click` | `target` (thứ cần bấm, bằng lời), `x`, `y`, `button` (`left`, `right`, `middle`), `count` (1 hoặc 2), `control` (`large_labelled`, `icon`, `other`) |
| `drag` | `x1`, `y1`, `x2`, `y2` |
| `scroll` | `x`, `y`, `dy` (-10 đến 10, số dương cuộn xuống) |
| `type_text` | `text` (tối đa 2.000 ký tự) |
| `press_keys` | `keys` (1 đến 4 tên phím, như `["ctrl", "c"]`) |
| `open_app` | `name`, tên một ứng dụng đã cài |
| `switch_screen` | `screen`: `left`, `right`, `top` hoặc `bottom`. Chỉ có khi có nhiều màn hình |

`open_app` dùng các mục `.desktop` mà trình mở ứng dụng sẽ hiện. Tên khớp nhiều ứng dụng thì bị từ chối, kèm danh sách ứng viên. Nếu ứng dụng đã có cửa sổ, Skyhand chuyển sang cửa sổ đó (trên COSMIC); nếu không, systemd chạy lệnh của mục đó, không qua shell và không chứa gì từ model. Kết quả cho biết có thấy cửa sổ không: `active`, `open` hoặc `not seen`.

## Chụp màn hình {#capture}

Máy chủ chụp qua `ext-image-copy-capture-v1` nếu compositor có, như COSMIC, và không có hộp thoại. Nếu không, trang dùng `getDisplayMedia`. Trang xin từng hình một, nên khi trang treo thì model cũng không thấy gì.

## Nhiều màn hình {#monitors}

Trên COSMIC, Skyhand làm việc trên từng màn hình một: ban đầu là màn hình có con trỏ, sau đó là màn hình mà model chọn bằng `switch_screen` hoặc bạn đưa con trỏ tới. Hình chụp, cú bấm, phím và nút DỪNG đều thuộc màn hình đó. Con trỏ sang màn hình khác bằng các bước tương đối nhỏ, và trước mỗi lần bấm, compositor được hỏi lại xem con trỏ ở màn hình nào. Nếu không chắc chắn thì không bấm.

## Kết nối {#connection}

Khi mất kết nối, máy chủ nối lại phiên Gemini, chờ 1, 2, 4 rồi 8 giây giữa các lần thử. Khoá không hợp lệ hoặc hết hạn mức thì phiên kết thúc ngay.

## Diễn biến và đánh giá {#trace}

`live.py` báo cho `trace.py` từng bước của phiên. Các bản ghi được ghi vào tệp lịch sử trên một luồng riêng, nên đĩa chậm hay đầy không làm trễ thao tác hay STOP; nếu ghi lỗi thì chỉ diễn biến dừng lại, phiên vẫn chạy. `stats.py` tính từ đó các con số của `GET /api/stats`. Trong diễn biến có gì: xem [Riêng tư](privacy.md#trace).

Diễn biến cho biết thao tác đã được gửi, không cho biết nó có thành công không. Chỉ bước đánh giá, `scripts/eval.py`, mới nói được các việc thành công bao nhiêu lần: nó chạy chúng trên một trang tự báo những gì trang nhận được.
