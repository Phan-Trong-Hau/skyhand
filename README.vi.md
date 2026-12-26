# Skyhand

[English](README.md) · **Tiếng Việt**

Trợ lý điều khiển máy tính bằng giọng nói, cho Pop!_OS COSMIC (Wayland).
Gemini Live nghe bạn nói và nhìn màn hình; Skyhand di chuột thật và nhấn phím thật.

> **Dữ liệu rời khỏi máy.** Giọng nói, tin nhắn bạn gõ, hình toàn màn hình và, trên COSMIC, tên và tiêu đề cửa sổ đang dùng
> được gửi tới Google. Với gói miễn phí, Google dùng dữ liệu đó để cải thiện sản phẩm. Trước khi bắt đầu, hãy
> đóng trình quản lý mật khẩu, file `.env` và các cuộc trò chuyện riêng tư.

> **Hãy ngồi trước máy khi bật điều khiển.** AI có thể hiểu sai, bấm nhầm, hoặc bị chữ trên màn hình lừa.
> Ở mức Toàn quyền, nó còn xóa, gửi và thanh toán mà không hỏi. Xem [rủi ro còn lại](site/docs/vi/safety-model.md#risks).

> **Chỉ Wayland, và tốt nhất là một màn hình.** Trên COSMIC, Skyhand làm việc được với nhiều màn hình, mỗi lúc một màn hình, nhưng chưa được thử trên màn hình thật. Ở nơi khác, có hơn một màn hình thì không bật điều khiển được. Đừng dùng Skyhand trên X11: ứng dụng có thể chia sẻ màn hình
> mà không hỏi bạn, và chưa tự chặn việc này.

**[Tài liệu](site/docs/vi/index.md)**: [mức quyền](site/docs/vi/permissions.md) ·
[duyệt thao tác](site/docs/vi/approval.md) · [dừng](site/docs/vi/stop.md) · [riêng tư](site/docs/vi/privacy.md) ·
[mô hình an toàn](site/docs/vi/safety-model.md) · [cấu hình](site/docs/vi/configuration.md) · [các lệnh](site/docs/vi/commands.md)

## Cài đặt

> **Chưa có bản phát hành.** [Trang Releases](https://github.com/Phan-Trong-Hau/skyhand/releases) còn trống cho tới bản đầu tiên.
> Trong lúc chờ, hãy [tự dựng gói](#tự-dựng-gói).

Cần máy x86-64 với phiên Wayland, cùng một [Gemini API key](#lần-chạy-đầu). Không bắt buộc có micro.
Các gói mới thử trên Pop!_OS 24.04 (COSMIC).

### Tải về và kiểm tra

Ở [trang Releases](https://github.com/Phan-Trong-Hau/skyhand/releases), tải `.deb` hoặc AppImage cùng với `SHA256SUMS` vào một thư mục:

```sh
sha256sum --check --ignore-missing SHA256SUMS
```

Lệnh phải in ra tên file của bạn kèm `OK`. Các gói không có chữ ký số.

### `.deb` (nên dùng)

```sh
sudo apt install ./skyhand_0.1.0_amd64.deb
```

Sau đó mở **Skyhand** từ trình mở ứng dụng. Gói cài thêm `wl-clipboard` và luật udev cho uinput: từ đó
*mọi* chương trình trong phiên đăng nhập của bạn đều giả lập được chuột và bàn phím.

### AppImage

```sh
chmod +x skyhand-0.1.0.AppImage
./skyhand-0.1.0.AppImage
```

Nếu thiếu `wl-clipboard` hoặc [quyền dùng uinput](#quyền-dùng-uinput), nó hiện các lệnh cần chạy. Nó không chạy trên hệ chặn user
namespace, như Ubuntu 24.04 mặc định: ở đó hãy dùng `.deb`.

### Tự dựng gói

Cần `binutils` và các công cụ ở phần [Chạy từ mã nguồn](#chạy-từ-mã-nguồn). Hãy thoát Skyhand trước: bước kiểm tra cuối dùng cổng của nó.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup
make package CHECK_FLAGS=--without-input
cd dist/packages
```

### Lần chạy đầu

1. Tạo key tại <https://aistudio.google.com/apikey> rồi dán vào **Cài đặt**, nút bánh răng ở góc trên bên phải.
2. Chọn [mức quyền](site/docs/vi/permissions.md) bằng nút bên cạnh. Mặc định là **Cần thiết**; cẩn thận nhất là **Hỏi tất cả**.
3. Trong cài đặt phím tắt của COSMIC, thêm phím dừng khẩn cấp: một phím tắt tùy chỉnh chạy `skyhand --stop`. Với AppImage hoặc mã nguồn thì chạy lệnh này:

   ```sh
   curl -X POST http://127.0.0.1:8765/api/stop
   ```

4. Bấm **Bắt đầu** rồi nói hoặc gõ việc cần làm. Khi muốn Skyhand dùng chuột và bàn phím, bật **Cho phép điều khiển**.

Trên COSMIC, bấm **Bắt đầu** là ứng dụng xem toàn màn hình ngay, không có hộp thoại.

Muốn dừng, bấm **STOP** hoặc `Esc` trong cửa sổ, nói "dừng", hoặc dùng phím tắt của bạn. Nói "dừng" không có tác dụng khi micro tắt hoặc cửa sổ báo "Đang kết nối lại".
Phiên cũng [tự kết thúc](site/docs/vi/sessions.md#idle) sau 5 phút không có bạn và không có thao tác nào.

### Kiểm tra máy

| Cài bằng | Lệnh |
| --- | --- |
| `.deb` | `skyhand --doctor` |
| AppImage | `./skyhand-0.1.0.AppImage --doctor` |
| mã nguồn | `make doctor` |

Mỗi mục in `ok` hoặc `FAIL` kèm việc cần làm, và không bao giờ in API key.
Nếu cổng 8765 đang được dùng thì một Skyhand khác đang chạy; tắt dịch vụ bằng `systemctl --user stop skyhand`.

### Cập nhật

Trước tiên chọn **Thoát** ở biểu tượng trên khay. Key, cài đặt và lịch sử vẫn còn.

- `.deb`: cài bản mới đè lên bản cũ.
- AppImage: thay file.
- Mã nguồn: `git pull`, rồi `make setup`.

### Gỡ cài đặt

- `.deb`: `sudo apt remove skyhand`, rồi **khởi động lại máy**: chương trình nào đã mở uinput thì vẫn giữ quyền tới khi tắt.
- AppImage: xóa file. Nếu đã thêm luật udev, chạy `sudo rm /etc/udev/rules.d/60-skyhand-uinput.rules` rồi khởi động lại.
- Mã nguồn: xóa thư mục, và luật udev như trên. Nếu đã cài [dịch vụ](site/docs/vi/configuration.md#service), trước đó hãy chạy
  `systemctl --user disable --now skyhand` và xóa `~/.config/systemd/user/skyhand.service`.

`~/.config/skyhand` (key và cài đặt) và `~/.local/share/skyhand` (lịch sử và [diễn biến](site/docs/vi/privacy.md#trace), không mã hóa) còn lại tới khi bạn xóa.

Có gì không chạy? Xem [Xử lý sự cố](site/docs/vi/troubleshooting.md). Đừng bao giờ gửi API key hay link mà Skyhand in ra cho ai.

## Chạy từ mã nguồn

Cần git, make, [uv](https://docs.astral.sh/uv/) và [Node.js](https://nodejs.org/) 22.22.2+, 24.15+ hoặc 26+ kèm npm.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup    # không tự chạy sudo; in ra các lệnh cần sudo
```

### Quyền dùng uinput

Cài `wl-clipboard` bằng `sudo apt install wl-clipboard`, và thêm luật udev. Sau đó, *mọi* chương trình trong phiên đăng nhập của bạn đều
giả lập được chuột và bàn phím.

```sh
echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee /etc/udev/rules.d/60-skyhand-uinput.rules
sudo udevadm control --reload && sudo udevadm trigger
```

### Chạy

```sh
make doctor   # máy đã sẵn sàng chưa?
make run      # in ra link để mở trong trình duyệt
```

Mở đúng link được in ra và đừng gửi nó cho ai: trong đó có mã truy cập. Hãy chia sẻ **toàn màn hình**, không chọn cửa sổ hay tab,
nếu không Skyhand sẽ bấm sai chỗ.

## Phát triển

```sh
make dev      # dựng lại trang khi sửa; sửa Python thì chạy lại
make lint test build
make app      # chạy ứng dụng desktop từ mã nguồn
make package  # dựng .deb và AppImage vào dist/packages, rồi kiểm tra chúng
```

Xem [CONTRIBUTING.md](CONTRIBUTING.md), [kiểm thử](site/docs/vi/develop.md), [SECURITY.md](SECURITY.md) và [CHANGELOG.md](CHANGELOG.md). Giấy phép MIT.
