---
title: Mức quyền
description: Ba mức quyền, và danh sách chính xác các thao tác phải chờ bạn duyệt.
group: use
order: 1
was: levels
---

Nút ở góc trên bên phải cho biết mức đang dùng và để đổi mức. Mức được nhớ lại.

| Mức | Hỏi trước | Điều khiển |
| --- | --- | --- |
| Hỏi tất cả | mọi cú bấm chuột, kéo thả, mở ứng dụng bất kỳ, và tất cả những gì ở dòng dưới | bạn tự bật |
| Cần thiết (mặc định) | Enter, Delete, phần lớn phím tắt, bấm chuột giữa, đoạn chữ nhiều dòng, mở terminal hay ứng dụng tương tự, và cú bấm để gửi, thanh toán hay xoá | bạn tự bật |
| Toàn quyền | không hỏi gì | tự bật khi bắt đầu phiên |

> Ở mức Toàn quyền, Skyhand nhấn Enter, xoá, gửi và thanh toán mà không hỏi, kể cả khi nó hiểu sai ý bạn.

Hạ mức thì lúc nào cũng được. Chỉ bạn mới nâng được mức: điều khiển phải đang tắt và đã qua 2 giây từ thao tác cuối.

## Những gì phải hỏi {#asked}

Mã chương trình quyết định việc này, không phải AI, trừ một chỗ: mục đầu tiên dưới đây dựa vào việc AI nói nó đang bấm vào đâu. Ở mức **Cần thiết** và **Hỏi tất cả**:

- cú bấm mà Gemini đánh dấu là gửi, thanh toán hay xoá, hoặc mô tả bằng từ như “gửi”, “thanh toán”, “xoá”. Nó có thể nhầm, nên nút bị nhận lầm thành thứ khác sẽ không được hỏi ở mức **Cần thiết**;
- Enter, Delete, và dán bằng Shift+Insert;
- F1 đến F12, một mình hay trong tổ hợp;
- Backspace, Tab, hoặc gõ bất cứ gì, sau khi Skyhand đã chọn tất cả bằng Ctrl+A, cho tới khi nó đã gõ hoặc xoá trong chính cửa sổ đó (nơi không biết được cửa sổ đang dùng thì tới hết phiên);
- mọi tổ hợp có Super;
- tổ hợp có Ctrl, trừ Ctrl cộng một trong các phím A, C, F, L, T, Y, Z, Tab, và Ctrl+Shift+Tab;
- bấm chuột giữa, và gõ đoạn chữ có xuống dòng hay ký tự điều khiển khác, trừ tab;
- mở một ứng dụng, hoặc chuyển sang nó theo tên, trừ khi đó là ứng dụng thông thường.

Ứng dụng thông thường tự khai là dùng cho văn phòng, đồ hoạ, âm thanh, video, web, trò chơi, học tập hoặc tiện ích nhỏ, và chỉ root sửa được các tệp của nó. Terminal, công cụ lập trình, cài đặt, trình quản lý gói, nơi giữ mật khẩu và ứng dụng không rõ loại thì phải hỏi. Mọi thứ chỉ cài cho tài khoản của bạn cũng vậy, như nhiều Flatpak: Skyhand có thể đã tự viết ra mục đó. Yêu cầu duyệt cho thấy lệnh sẽ chạy.

Ở mức **Hỏi tất cả** còn có mọi cú bấm khác, mọi lần kéo thả, mọi lần mở ứng dụng, phím Space và phím menu, và Alt một mình, cùng Shift, hoặc cộng phím chữ, số hay dấu.

Bị chặn ở mọi mức: SysRq, các phím nguồn và ngủ, Alt+PrintScreen, và Ctrl+Alt cộng Delete, Backspace hoặc F1 đến F12.

Mọi thứ khác chạy mà không hỏi, như phím chữ và mũi tên nhấn một mình, Alt+Tab, cuộn, mở ứng dụng thông thường và gõ chữ trên một dòng, trừ khi vừa chọn tất cả.
