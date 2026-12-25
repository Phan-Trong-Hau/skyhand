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

> Các script này thao tác thật trên máy bạn, trừ `probe_approval.py`.

| Script | Tác dụng |
| --- | --- |
| `scripts/check_pointer.py` | Đưa con trỏ tới 5 điểm, không bấm |
| `scripts/check_grounding.py` | Mở một trang có 10 nút ở cổng 8766, để đo độ chính xác khi bấm |
| `scripts/probe_approval.py` | Thử duyệt bằng giọng nói với Gemini thật và giọng tổng hợp. `--action click`, `--language vi` |
| `scripts/eval.py --yes-control-my-mouse` | Chạy 30 việc và in tỉ lệ thành công. `--only ID,ID` để chọn vài việc. Thoát Skyhand trước, và nhấn phím bất kỳ để dừng |

Chạy bằng `uv run python`. Hai script cuối tốn hạn mức API.
