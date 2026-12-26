---
title: Phiên và lịch sử
description: Một phiên bắt đầu và kết thúc ra sao, và những gì được lưu trên máy bạn.
group: use
order: 5
was: sessions
---

Một phiên kéo dài từ lúc bấm **Bắt đầu** tới lúc bấm **Kết thúc**. Đóng cửa sổ ứng dụng cũng kết thúc phiên và tắt điều khiển, nhưng ứng dụng còn ở khay tới khi bạn chọn **Thoát**.

Trên COSMIC, cửa sổ Skyhand tự thu nhỏ trước khi thao tác và hiện lại khi cần bạn duyệt. Nếu bạn mở nó trong lúc bật điều khiển, thao tác chờ tới khi bạn sang cửa sổ khác, nói, nhắn tin hoặc bật lại điều khiển.

Phiên mới không nhớ phiên trước.

## Phiên bị bỏ quên tự kết thúc {#idle}

Sau 5 phút mà bạn không nói, không gõ gì và Skyhand không làm gì, phiên kết thúc và điều khiển tắt, nên giọng nói và màn hình của bạn không còn tới Google. Cửa sổ cho biết lý do. Chỉ bạn mới bắt đầu được phiên mới.

- Chọn thời gian khác trong **Cài đặt** khi không có phiên nào: 2, 5, 10 hoặc 30 phút, hoặc không bao giờ.
- Thao tác đang chạy, hoặc đang chờ bạn duyệt, được làm cho xong trước.
- Giọng của chính Skyhand và tiếng vọng của nó không được tính là bạn. Người khác hay tivi gần micro thì có.
- Nếu máy đã ngủ, phiên kết thúc ngay khi máy thức dậy, dù bạn chọn thời gian nào.
- Trên COSMIC, phiên kết thúc ngay khi màn hình khoá, do bạn hay tự khoá, dù bạn chọn thời gian nào. Phiên cũng kết thúc nếu Skyhand không còn biết màn hình có khoá không.

> Trên desktop khác, hoặc nếu Skyhand báo không nhận ra được lúc khoá, khoá màn hình có thể không kết thúc phiên. Hãy bấm **Kết thúc** hoặc **STOP** trước khi rời máy.

## Lịch sử {#history}

Skyhand lưu chữ của mỗi phiên: lời bạn nói và gõ, câu trả lời, thao tác, kết quả duyệt, và điều khiển được bật hay tắt bởi cái gì. Nó không lưu tiếng và hình.

Nút **Lịch sử** liệt kê 100 phiên mới nhất. Bạn xoá được một hoặc tất cả khi điều khiển đang tắt.

> Chữ mà Skyhand đã gõ vào ứng dụng khác cũng nằm trong lịch sử, và tệp không được mã hoá: `~/.local/share/skyhand/history.db`.

## Diễn biến {#trace}

Cùng với mỗi phiên, Skyhand còn giữ diễn biến trong 30 ngày: model được cho biết gì, gọi công cụ nào với tham số gì, nhận lại gì, và mỗi bước mất bao lâu. Xem [trong đó có gì](privacy.md#trace).

Diễn biến bị xoá cùng phiên khi bạn xoá phiên đó. Nếu không muốn giữ, đặt `SKYHAND_TRACE=0` như ở trang [Cấu hình](configuration.md#environment).
