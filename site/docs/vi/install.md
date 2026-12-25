---
title: Cài đặt
description: Cài gói .deb, chạy AppImage hoặc dùng mã nguồn, rồi kiểm tra máy.
group: begin
order: 2
was: install
---

{{#unreleased}}
Chưa có bản phát hành, nên bạn tự dựng gói. Cần binutils và các công cụ ở mục [Từ mã nguồn](#source). Hãy thoát skyhand trước: bước kiểm tra cuối dùng cổng của nó.

```sh Dựng gói
{{build}}
```
{{/unreleased}}
{{#released}}
Tải gói .deb hoặc AppImage, cùng `SHA256SUMS`, từ [trang Releases]({{repo}}/releases) vào một thư mục. Lệnh này phải in ra tên tệp kèm `OK`:

```sh Kiểm tra tệp
{{verify}}
```
{{/released}}

Các gói không có chữ ký số. Chúng không cần Python hay Node.js.

## Gói .deb (nên dùng) {#deb}

```sh .deb
{{deb}}
```

Sau đó mở skyhand từ trình mở ứng dụng. Gói cài thêm `wl-clipboard` và một luật udev cho `/dev/uinput`, tức chuột và bàn phím ảo.

> Có luật đó rồi thì mọi chương trình trong phiên đăng nhập của bạn đều giả lập được chuột và bàn phím.

## AppImage {#appimage}

```sh AppImage
{{appImage}}
```

Nếu thiếu `wl-clipboard` hoặc quyền dùng `/dev/uinput`, nó hiện các lệnh cần chạy. Nó không chạy ở nơi chặn user namespace, như Ubuntu 24.04 mặc định: ở đó hãy dùng .deb.

## Từ mã nguồn {#source}

Cần git, make, [uv](https://docs.astral.sh/uv/), và [Node.js](https://nodejs.org/) 22.22.2+, 24.15+ hoặc 26+ kèm npm.

```sh Chuẩn bị
{{source}}
```

Bước này không dùng sudo. Nó in ra các lệnh cần sudo để bạn tự chạy:

```sh Quyền dùng chuột và bàn phím
{{access}}
```

Rồi khởi động skyhand và mở đúng link nó in ra. Link có mã truy cập: đừng gửi cho ai.

```sh Kiểm tra và chạy
{{run}}
```

## Kiểm tra máy {#doctor}

Lệnh in `ok` hoặc `FAIL` cho từng mục, kèm việc cần làm. Nó không bao giờ in khoá API.

```sh Kiểm tra, .deb
{{doctorDeb}}
```

```sh Kiểm tra, AppImage
{{doctorAppImage}}
```

```sh Kiểm tra, mã nguồn
{{doctorSource}}
```

Khi chạy từ mã nguồn, dòng `port` cũng báo lỗi nếu skyhand đang chạy.
