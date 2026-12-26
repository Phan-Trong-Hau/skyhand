---
title: Dừng Skyhand
description: Mọi cách tắt điều khiển ngay lập tức, và phím tắt dừng khẩn cấp.
group: use
order: 4
was: stop
---

Mỗi cách sau đều tắt điều khiển ngay, và chỉ bạn mới bật lại được:

- nút **STOP** trong cửa sổ và, trên COSMIC, nút **DỪNG** ở góc dưới bên phải màn hình mà Skyhand đang làm việc;
- phím `Esc`, khi cửa sổ Skyhand đang được chọn;
- nói hoặc gõ “dừng” hay “stop”;
- **Dừng điều khiển** ở biểu tượng trên khay;
- một phím tắt của riêng bạn, dùng được từ mọi cửa sổ.

Điều khiển cũng tắt khi một [phiên bị bỏ quên](sessions.md#idle) tự kết thúc.

> Nói “dừng” không có tác dụng khi micro tắt hoặc khi cửa sổ báo “Đang kết nối lại”.

## Phím tắt dừng khẩn cấp {#shortcut}

Trong cài đặt bàn phím của COSMIC, thêm một phím tắt tuỳ chỉnh chạy lệnh này, nếu cài bằng .deb:

```sh Dừng, .deb
{{stopDeb}}
```

Với AppImage hoặc mã nguồn (cần `curl`):

```sh Dừng, AppImage và mã nguồn
{{stopOther}}
```

Hãy bấm thử một lần khi điều khiển đang bật: công tắc **Cho phép điều khiển** phải tắt.

## Giới hạn số thao tác {#limit}

Sau 15 thao tác mà bạn không nói, không nhắn và không bấm Cho phép, Skyhand chờ bạn. Câu trả lời trong khoảng 4 giây sau tiếng của chính nó có thể bị coi là tiếng vọng và không được tính: hãy nói lại, hoặc gõ. Ở mức Toàn quyền, giới hạn là 100.
