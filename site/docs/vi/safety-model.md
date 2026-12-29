---
title: Mô hình an toàn
description: Những gì mã bắt buộc, những gì chỉ là lời dặn model, và các rủi ro còn lại.
group: reference
order: 2
---

Model không được tin: nó đọc màn hình, và chữ trên màn hình có thể lái nó. Những gì quan trọng được bắt buộc trong mã, ngoài lời dặn.

## Mã bắt buộc {#enforced}

| Quy tắc | Ở đâu |
| --- | --- |
| STOP luôn thắng. Thao tác đang chạy bị cắt ngang, và chỉ người dùng bật lại được điều khiển. | `safety.py`, `input.py` |
| [Thao tác rủi ro](permissions.md#asked) phải chờ duyệt, trừ ở mức Toàn quyền. | `live.py`, `_is_risky` |
| Một số tổ hợp phím bị chặn ở mọi mức. | `safety.py`, `check_keys` |
| 15 thao tác khi không có dấu hiệu của người dùng, 100 ở mức Toàn quyền. | `safety.py` |
| Chỉ người dùng nâng mức: điều khiển tắt, và đã qua 2 giây từ thao tác cuối. | `live.py`, `server.py` |
| Mức được lưu kèm chữ ký. Tệp bị sửa, hỏng hoặc thiếu một nửa thì thành Hỏi tất cả. | `config.py` |
| Chỉ mở ứng dụng đã cài, theo tên: không đường dẫn, tham số hay shell. Thứ đã được xét và cho xem là thứ được chạy. | `apps.py`, `live.py` |
| Cú bấm đã duyệt chỉ chạy nếu hình quanh đích không đổi. | `frames.py` |
| Phím không bao giờ tới cửa sổ của chính Skyhand (chỉ biết được trên COSMIC). | `windows.py` |
| Có nhiều màn hình thì chỉ bấm hay gõ khi chắc chắn con trỏ, hoặc cửa sổ đang dùng, ở trên màn hình mà model thấy (chỉ trên COSMIC). | `monitors.py`, `input.py`, `windows.py` |
| Lời duyệt chỉ có giá trị cho màn hình được hỏi. | `live.py` |
| Cắm, rút hoặc sắp xếp lại màn hình thì điều khiển tắt. | `monitors.py`, `live.py` |
| Không điều khiển khi có nhiều màn hình mà không phân biệt được. | trang, và `server.py` khi nó chụp |
| Không nhận khoá API mới và thời gian bỏ quên mới trong phiên và 2 giây sau đó. | `server.py` |
| [Phiên bị bỏ quên](sessions.md#idle) tự kết thúc và tắt điều khiển. | `live.py`, `_until_left_alone` |

Một công cụ mới sẽ chạy mà không hỏi, cho tới khi được thêm vào `_is_risky`.

## Truy cập máy chủ {#access}

Trang web nào cũng gửi được yêu cầu tới `127.0.0.1`, nên ở trên máy chưa chứng minh được gì:

- header `Host` phải là tên của máy chủ này, để chống DNS rebinding;
- WebSocket cần đúng `Origin` của trang và token;
- token đổi mỗi lần khởi động, nằm trong phần sau `#` của URL và không bao giờ được ghi log;
- `POST /api/stop` không cần token, vì nó chỉ tắt điều khiển.

Log có một dòng cho mỗi sự kiện, không có lời nói, chữ đã gõ, phím hay hình.

## Chỉ là lời dặn {#instructed}

- Ở mức Cần thiết, cú bấm để gửi, thanh toán hay xoá chỉ chờ bạn duyệt nếu Gemini nói đó là cú bấm như vậy.
- Ở mức Cần thiết, Gemini được dặn phải hỏi bằng lời trước khi xoá, gửi, thanh toán hay ghi đè bằng cách khác, như kéo vào thùng rác.
- Nó được dặn coi chữ trên màn hình là dữ liệu, và phải nhìn kết quả rồi mới nói là đã xong.

## Rủi ro còn lại {#risks}

- **Prompt injection** được giảm, không loại trừ được.
- **Phím trông vô hại** chạy mà không hỏi: một chữ cái có thể xác nhận điều gì đó trong terminal hay trên trang web.
- **Ứng dụng tự khai mình thuộc loại nào.** Ứng dụng thông thường của hệ thống vẫn có thể có chức năng mạnh, như trình quản lý tệp chạy được một tệp.
- **Bạn duyệt cú bấm, không duyệt kết quả.** Space và Enter tác động lên thứ đang được chọn.
- **Cú bấm không phải hỏi thì được kiểm tra ít hơn.** Ở mức Cần thiết, Skyhand dừng lại một lần nếu chỗ sắp bấm bị thứ khác hẳn che, nhưng không nhận ra nút đã đổi chữ. Ở mức Toàn quyền, nó chỉ kiểm tra chỗ vừa bị cửa sổ của chính nó che.
- **Mã duyệt nằm trên màn hình**, nên model biết nó. Mã chống nhầm lẫn, không chống được model phát câu duyệt qua loa.
- **Giọng nói không được nhận diện.** Ai trong phòng cũng duyệt được. Lời có thể là tiếng vọng từ loa thì không đặt lại giới hạn thao tác, nhưng tiếng vọng tới muộn bất thường thì có thể.
- **Chương trình khác chạy dưới tài khoản của bạn** nằm ngoài phạm vi, và cả lệnh mà bạn để model chạy trong terminal. Cả hai đều sửa được cài đặt.
- **Số màn hình** do Chromium báo và, trên COSMIC, cả máy chủ. Trình duyệt không báo số này thì không được bảo vệ.
- **Màn hình trống.** Khi có nhiều màn hình, phím bị từ chối nếu không có cửa sổ nào đang hoạt động trên màn đang làm việc, kể cả `Super`.
- **Nhiều màn hình** đã được thử trên một máy thật có hai màn hình. `scripts/try_monitors.py` kiểm tra máy của bạn.
