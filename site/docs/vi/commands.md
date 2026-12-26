---
title: Các lệnh
description: Tham số của ứng dụng, các lệnh make và các script.
group: reference
order: 6
---

## Ứng dụng {#app}

Gói .deb cài lệnh `skyhand`. AppImage nhận cùng các tham số.

| Lệnh | Tác dụng |
| --- | --- |
| `skyhand` | Mở ứng dụng |
| `skyhand --stop` | Tắt điều khiển. Mã thoát là 1 nếu không có Skyhand nào trả lời |
| `skyhand --doctor` | Kiểm tra máy. Mã thoát là 1 nếu có mục lỗi |

## Lệnh make {#make}

| Lệnh | Tác dụng |
| --- | --- |
| `make setup` | Cài thư viện, dựng trang, in các lệnh cần sudo |
| `make doctor` | Kiểm tra máy |
| `make run` | Chạy máy chủ; có thao tác trên máy bạn |
| `make app` | Chạy ứng dụng desktop từ mã nguồn; có thao tác trên máy bạn |
| `make dev` | Chạy máy chủ và dựng lại trang khi mã đổi |
| `make web` | Dựng trang |
| `make build` | Dựng trang, ứng dụng và trang web này |
| `make test` | Chạy mọi kiểm thử |
| `make lint` | Kiểm tra kiểu viết và kiểu dữ liệu |
| `make package` | Dựng .deb và AppImage vào `dist/packages`, rồi kiểm tra |
| `make check-package` | Chỉ kiểm tra. Thêm `CHECK_FLAGS=--without-input` ở nơi không có `/dev/uinput` |
| `make open` | Mở trang của dịch vụ nền |

## Script {#scripts}

> `check_pointer.py`, `try_monitors.py`, `check_grounding.py` và `eval.py` thao tác thật trên máy bạn.

| Script | Tác dụng |
| --- | --- |
| `scripts/check_pointer.py` | Đưa con trỏ tới 5 điểm, không bấm |
| `scripts/try_monitors.py` | Đưa con trỏ qua lại giữa hai màn hình, không bấm và không chụp, rồi cho biết Skyhand có làm việc được với chúng không |
| `scripts/check_grounding.py` | Mở một trang có 10 nút ở cổng 8766, để đo độ chính xác khi bấm |
| `scripts/probe_approval.py` | Thử duyệt bằng giọng nói với Gemini thật và giọng tổng hợp. `--action click`, `--language vi` |
| `scripts/probe_icons.py --yes-use-quota` | Đo với Gemini thật xem các nút nhỏ chỉ có biểu tượng được bấm trúng bao nhiêu lần, trên màn hình dựng sẵn. `--sessions N`, và `--variant` để so sánh |
| `scripts/probe_usage.py --yes-use-quota` | Tìm hiểu với Gemini thật xem số token được báo cộng lại ra sao. Khi chưa biết điều đó, Skyhand không hiện token hay chi phí |
| `scripts/eval.py --yes-control-my-mouse` | Chạy 36 việc, in tỉ lệ thành công, và giữ kết quả cùng diễn biến trong `eval/runs/`. `--only ID,ID` để chọn vài việc. Thoát Skyhand trước, và nhấn phím bất kỳ để dừng |
| `scripts/eval_report.py show RUN…` | Tỉ lệ thành công của vài lần chạy gộp lại, kèm độ bất định. Mỗi lần chạy là một thư mục trong `eval/runs/` |
| `scripts/eval_report.py compare --base RUN… --new RUN…` | Cho biết các lần chạy mới có tệ hơn không. Thoát với mã 1 nếu tệ hơn, 2 nếu không so sánh được |

Chạy bằng `uv run python`. Các script `probe_` và `eval.py` tốn hạn mức API.
