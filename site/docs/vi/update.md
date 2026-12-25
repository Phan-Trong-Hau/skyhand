---
title: Cập nhật và gỡ
description: Chuyển sang bản mới, hoặc gỡ skyhand và những gì còn lại.
group: begin
order: 4
---

## Cập nhật {#update}

skyhand không tự tìm bản mới. Chọn **Thoát** ở biểu tượng trên khay, rồi cài gói .deb mới đè lên bản cũ hoặc thay tệp AppImage. Khoá, cài đặt và lịch sử vẫn còn. Từ mã nguồn:

```sh Cập nhật từ mã nguồn
{{updateSource}}
```

## Gỡ cài đặt {#uninstall}

Gỡ gói .deb rồi khởi động lại máy: chương trình nào đã mở chuột và bàn phím ảo thì vẫn giữ chúng tới khi tắt.

```sh Gỡ gói .deb
{{removeDeb}}
```

Với AppImage hoặc mã nguồn, xoá tệp hoặc thư mục đó. Nếu bạn đã tự thêm luật udev, xoá luật rồi khởi động lại máy:

```sh Xoá luật udev
{{removeRule}}
```

`~/.config/skyhand` (khoá và cài đặt) và `~/.local/share/skyhand` (lịch sử) còn đó tới khi bạn xoá.
