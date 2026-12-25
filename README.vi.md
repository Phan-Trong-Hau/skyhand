# skyhand

[English](README.md) · **Tiếng Việt**

Trợ lý điều khiển máy tính bằng giọng nói, cho Pop!_OS COSMIC (Wayland), một màn hình.
Có thể cài như một ứng dụng (`.deb`, AppImage) hoặc chạy từ mã nguồn trong trình duyệt.
skyhand gửi tiếng micro và hình màn hình (tối đa 1 khung/giây, thêm một khung ngay sau mỗi thao tác) tới Gemini Live;
chuột và bàn phím được điều khiển qua thiết bị ảo uinput.

> **Dữ liệu rời khỏi máy.** Giọng nói, tin nhắn bạn gõ, tên và tiêu đề cửa sổ đang dùng (sau mỗi thao tác, trên COSMIC) và toàn bộ hình màn hình được gửi tới Google. Với gói
> miễn phí, Google dùng dữ liệu đó để cải thiện sản phẩm. Trước khi bắt đầu một phiên, hãy
> đóng trình quản lý mật khẩu, file `.env` và các cuộc trò chuyện riêng tư.

> **Chỉ hỗ trợ một màn hình.** Con trỏ ảo không gắn với màn hình nào, nên khi có nhiều màn hình nó có thể bấm ở màn hình khác với
> hình bạn duyệt. Vì vậy trang không cho bật điều khiển, và tắt điều khiển nếu bạn cắm thêm màn hình; nghe, nhìn và trả lời vẫn dùng
> được, nhưng trong ứng dụng trên COSMIC thì skyhand chỉ xem một màn hình và bạn không chọn được cái nào. Việc kiểm tra này dựa vào Chromium
> (ứng dụng desktop dùng sẵn) và, trong ứng dụng trên COSMIC, cả máy chủ skyhand; trình duyệt không báo số màn hình thì không được bảo vệ.

> **Chỉ hỗ trợ Wayland.** Trên X11 không có hộp thoại chọn màn hình: ứng dụng có thể chia sẻ màn
> hình mà không hỏi bạn. Đừng dùng skyhand trong phiên X11; hiện chương trình chưa tự chặn việc này.

## Cài đặt

> **Chưa có bản phát hành.** [Trang Releases](https://github.com/Phan-Trong-Hau/skyhand/releases) còn trống cho tới bản đầu tiên. Trong lúc chờ,
> hãy [tự dựng gói](#tự-dựng-gói): bạn nhận được đúng hai file đó trong `dist/packages`, và phần còn lại dưới đây vẫn dùng được nguyên như vậy.

| Cách | Dành cho | Cần |
| --- | --- | --- |
| [`.deb`](#deb-nên-dùng) (nên dùng) | Pop!_OS 24.04 | quyền quản trị một lần |
| [AppImage](#appimage) | dùng thử mà không cài gói | hai lệnh `sudo`, nếu máy còn thiếu gì |
| [Mã nguồn](#chạy-từ-mã-nguồn) | sửa mã, hoặc chạy trong trình duyệt | git, make, uv, Node.js |

**Yêu cầu:** máy x86-64, phiên Wayland, một màn hình, có mạng, và một [Gemini API key](#api-key). Không bắt buộc có micro: bạn gõ chữ cũng được.
Các gói mới thử trên Pop!_OS 24.04 (COSMIC), và không cần Python hay Node.js.

### Tải về và kiểm tra

Ở [trang Releases](https://github.com/Phan-Trong-Hau/skyhand/releases), tải file `.deb` **hoặc** AppImage cùng với `SHA256SUMS` vào một thư mục. Rồi trong thư mục đó:

```sh
sha256sum --check --ignore-missing SHA256SUMS
```

Lệnh phải in ra tên file của bạn kèm `OK`. Nếu không, hãy xóa file rồi tải lại. Bước này cho biết file tải về nguyên vẹn; các gói không có chữ ký số.

### `.deb` (nên dùng)

```sh
sudo apt install ./skyhand_0.1.0_amd64.deb
```

Sau đó mở **skyhand** từ trình mở ứng dụng, hoặc chạy `skyhand`, rồi làm tiếp phần [lần chạy đầu](#lần-chạy-đầu).

Gói tự cài `wl-clipboard` và luật udev cho uinput. **Lưu ý:** từ đó *mọi* chương trình trong phiên
đăng nhập của bạn đều giả lập được chuột và bàn phím, không riêng skyhand.

### AppImage

```sh
chmod +x skyhand-0.1.0.AppImage
./skyhand-0.1.0.AppImage
```

AppImage không tự cài gì. Nếu thiếu `wl-clipboard` hoặc [quyền dùng uinput](#quyền-dùng-uinput), nó hiện
và in ra terminal các lệnh cần chạy. Trên hệ thống chặn user namespace (như Ubuntu 24.04 mặc
định), nó không chạy, vì khi đó Chromium mất sandbox: hãy dùng `.deb`. Với xdg-desktop-portal từ 1.21, chia sẻ màn hình có thể bị từ chối vì
AppImage không cài file `.desktop`; việc này chưa được thử.

### Tự dựng gói

Cần các công cụ ở phần [Chạy từ mã nguồn](#chạy-từ-mã-nguồn), thêm `binutils`. Hãy thoát skyhand trước: bước kiểm tra cuối dùng cổng của nó.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup
make package CHECK_FLAGS=--without-input
cd dist/packages
```

Tùy chọn đó để bước kiểm tra cuối vẫn đạt trên máy chưa có quyền dùng uinput.

### Lần chạy đầu

1. Tạo một [Gemini API key](#api-key), mở **Cài đặt** (nút bánh răng ở góc trên bên phải) rồi dán vào.
2. Chọn [mức quyền](#mức-quyền) bằng nút bên cạnh. Mặc định là **Cần thiết**; mới dùng mà muốn cẩn thận nhất thì chọn **Hỏi tất cả**.
3. Gán [phím tắt dừng khẩn cấp](#phím-tắt-dừng-khẩn-cấp).
4. Đóng những gì Google không nên thấy, rồi bấm **Bắt đầu** và nói hoặc gõ việc cần làm. Khi muốn skyhand dùng chuột và bàn phím, bật **Cho phép điều khiển**.

### Kiểm tra máy

| Cài bằng | Lệnh |
| --- | --- |
| `.deb` | `skyhand --doctor` |
| AppImage | `./skyhand-0.1.0.AppImage --doctor` |
| mã nguồn | `make doctor` |

Mỗi mục kiểm tra in một dòng, `ok` hoặc `FAIL` kèm việc cần làm. Lệnh không khởi động gì và không bao giờ in API key. Riêng `make doctor`
báo lỗi mục `port` khi skyhand đang chạy.

### Cập nhật

skyhand không tự tìm bản mới. Trước tiên chọn **Thoát** ở biểu tượng trên khay, rồi:

- `.deb`: tải bản mới và cài bằng `sudo apt install` như trên;
- AppImage: thay file cũ bằng file mới;
- mã nguồn: `git pull`, rồi `make setup`.

Key, cài đặt và lịch sử vẫn còn.

### Gỡ cài đặt

- `.deb`: `sudo apt remove skyhand`, rồi **khởi động lại máy**: gói thu lại quyền dùng uinput, nhưng chương
  trình nào đã mở nó thì vẫn giữ quyền tới khi tắt. Nếu bạn (hoặc gói khác, như Steam) có luật udev riêng cho
  uinput thì quyền vẫn còn; lệnh gỡ in ra file luật đó.
- AppImage: xóa file. Nếu đã thêm luật udev, xóa nó bằng `sudo rm /etc/udev/rules.d/60-skyhand-uinput.rules` rồi khởi động lại máy.
- Mã nguồn: xóa thư mục, và luật udev như trên. Nếu đã cài [dịch vụ](#chạy-như-dịch-vụ-tùy-chọn), trước đó hãy chạy
  `systemctl --user disable --now skyhand` và xóa `~/.config/systemd/user/skyhand.service`.

Hai thư mục còn lại trong thư mục cá nhân, xóa tay nếu muốn:

- `~/.config/skyhand`: API key, mức quyền (`settings.json`, `settings.key`), ngôn ngữ (`language`) và dữ liệu của cửa sổ ứng dụng;
- `~/.local/share/skyhand`: lịch sử phiên.

### Xử lý sự cố

Trước hết hãy chạy [lệnh kiểm tra](#kiểm-tra-máy).

| Bạn thấy | Cách xử lý |
| --- | --- |
| "skyhand cần thêm một bước" | Chạy các lệnh nó hiện, rồi bấm **Thử lại**. Các lệnh cũng được in ra terminal. |
| Không dùng được `/dev/uinput` dù đã có luật | Khởi động lại máy. |
| "Cổng 8765 đang được dùng" | Một skyhand khác đang chạy, có thể là dịch vụ: `systemctl --user stop skyhand`. |
| AppImage báo không dùng được sandbox của Chromium | Cài bản `.deb`. |
| "Thiếu khoá API, hoặc Gemini từ chối khoá này" | Dán lại key trong **Cài đặt**, sau khi phiên đã kết thúc. |
| "Đã hết hạn mức miễn phí của Gemini" | Đợi rồi thử lại sau. |
| Không bật được điều khiển vì có nhiều màn hình | Chỉ để lại một màn hình. |
| skyhand không gõ phím | Nó không biết cửa sổ nào đang được chọn. Hãy chắc rằng đây là phiên Wayland. |
| skyhand tự nghe tiếng của nó | Đeo tai nghe. |
| `make setup` báo Node.js không hợp | Cài Node.js 22.22.2+, 24.15+ hoặc 26+; bản trong kho gói của Ubuntu 24.04 cũ hơn. |
| `make package` lỗi ở `/dev/uinput is missing or not writable` | Gói đã dựng xong, chỉ bước kiểm tra là lỗi. Thêm `CHECK_FLAGS=--without-input`. |

Vẫn chưa được? [Mở một issue](https://github.com/Phan-Trong-Hau/skyhand/issues) kèm kết quả kiểm tra. Đừng bao giờ gửi API key hay link mà skyhand in ra.

## Dùng ứng dụng

- Thêm hay đổi [API key](#api-key) trong **Cài đặt** (nút bánh răng ở góc trên bên phải), hoặc bằng mục **Đổi khoá API…** ở biểu
  tượng trên khay. Chưa có key thì bấm **Bắt đầu** sẽ được nhắc.
- Đóng cửa sổ là kết thúc phiên và tắt điều khiển, nhưng ứng dụng còn ở khay. Chọn **Thoát** để tắt hẳn.
- Trên COSMIC, ứng dụng **tự xem toàn màn hình mà không hỏi**, kể cả lần đầu: bấm **Bắt đầu** là skyhand bắt đầu xem, kết thúc phiên là
  ngừng hẳn. Trong lúc đó cửa sổ hiện **Đang xem màn hình**; COSMIC thì không báo gì. Con trỏ chuột không có trong hình.
- Trên hệ khác (compositor không có `ext-image-copy-capture-v1`), mỗi lần mở ứng dụng bạn phải chọn màn hình một lần. Khi đó màn hình **vẫn được chia sẻ giữa các phiên**, kể cả khi cửa sổ đã đóng;
  khi không có phiên thì không hình nào được gửi đi. Muốn ngừng thì bấm **Ngừng chia sẻ** trong cửa sổ hoặc
  **Ngừng chia sẻ màn hình** ở biểu tượng trên khay. Mở lại ứng dụng thì phải chọn lại.
- Trên COSMIC, khi model sắp thao tác, **cửa sổ skyhand tự thu nhỏ** để không che màn hình, rồi trả bàn phím về cửa sổ bạn dùng trước đó. Nó chỉ tự
  hiện lại khi cần bạn duyệt. Muốn mở lại, bấm biểu tượng ở khay hoặc trên dock. Trong lúc bật điều khiển, một nút **DỪNG** đỏ nằm ở góc dưới bên phải màn hình.
- Nếu đang chạy skyhand như dịch vụ, hãy tắt dịch vụ trước vì cả hai dùng chung cổng 8765:
  `systemctl --user stop skyhand`.

## Ngôn ngữ

skyhand dùng tiếng Anh cho tới khi bạn chọn **Tiếng Việt** trong **Cài đặt**. Lựa chọn áp dụng cho trang, biểu tượng ở khay, các hộp thoại, nút trên màn hình
và cả lời model nói (bạn nói tiếng khác thì nó trả lời bằng tiếng đó). Nó được lưu trong `~/.config/skyhand/language` (`en` hoặc `vi`; nội dung khác được coi là `en`)
và không đổi được khi đang có phiên.

Ngôn ngữ cũng quyết định câu duyệt: chỉ câu của ngôn ngữ đang chọn mới duyệt được. Tài liệu này viết cho tiếng Việt; với tiếng Anh, xem
[README tiếng Anh](README.md). Riêng "dừng" và "stop" thì luôn có tác dụng ở cả hai.

## Chạy từ mã nguồn

Cần git, make, [uv](https://docs.astral.sh/uv/) (nó tự tải Python), và [Node.js](https://nodejs.org/) 22.22.2+, 24.15+ hoặc 26+ kèm npm.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup    # cài thư viện, dựng trang web, in các lệnh cần sudo
make doctor   # kiểm tra máy đã sẵn sàng chưa (không in API key)
```

`make setup` không tự chạy `sudo`: hãy chạy `sudo apt install wl-clipboard` và luật udev dưới đây.

### Quyền dùng uinput

```sh
echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee /etc/udev/rules.d/60-skyhand-uinput.rules
sudo udevadm control --reload && sudo udevadm trigger
```

Hoặc khởi động lại máy sau lệnh đầu. **Lưu ý:** sau đó, *mọi* chương trình trong phiên đăng
nhập của bạn đều giả lập được chuột và bàn phím, không riêng skyhand.

### API key

Lấy key tại <https://aistudio.google.com/apikey>, mở **Cài đặt** trong trang rồi dán vào. Key được lưu vào `~/.config/skyhand/.env`
(chỉ bạn đọc được); trang chỉ được biết là có key hay chưa, không bao giờ nhận lại key. Phiên bắt đầu sau đó dùng key mới.

Để model không tự đổi key, máy chủ không nhận key khi đang có phiên (dù điều khiển đang tắt) và 2 giây sau đó, và ô nhập cũng biến mất.
Điều này không chặn được lệnh sửa thẳng file `.env`, kể cả lệnh mà model gõ vào terminal.

Khi chạy từ mã nguồn, có thể chép `.env.example` thành `.env` rồi điền `GEMINI_API_KEY=...`. Key lưu trong Cài đặt được ưu tiên hơn
file này và hơn biến môi trường. Model mặc định là `gemini-4-live`; đổi bằng biến `GEMINI_MODEL`.

### Phím tắt dừng khẩn cấp

Trong cài đặt phím tắt của COSMIC, thêm phím tắt tùy chỉnh chạy lệnh sau (nếu cài bằng `.deb`):

```sh
skyhand --stop
```

Với AppImage hoặc khi chạy từ mã nguồn, dùng lệnh này (cần `curl`):

```sh
curl -X POST http://127.0.0.1:8765/api/stop
```

Hãy bấm thử phím tắt khi điều khiển đang bật: công tắc **Cho phép điều khiển** phải tắt.

### Chạy

Chạy từ thư mục gốc của repo (để đọc được `.env`):

```sh
make run      # hoặc: uv run skyhand
```

Mở đúng link được in ra (có mã truy cập sau dấu `#`; đừng gửi link này cho ai).

## Bắt đầu một phiên

Bấm **Bắt đầu**. Trong ứng dụng trên COSMIC chỉ cần vậy. Trong trình duyệt, hãy cho phép micro và chia sẻ **toàn màn hình** (không chọn cửa sổ hay tab, vì
tọa độ bấm sẽ sai; nếu trình duyệt không cho biết bạn chọn gì, trang sẽ cảnh báo và bạn tự
kiểm tra). Khi công tắc **Cho phép điều khiển** tắt, skyhand chỉ xem và trả lời. Khi bật, nó hỏi bạn
nhiều hay ít là tùy [mức quyền](#mức-quyền).

Dừng bằng một trong các cách: nút **STOP** trong trang, nút **DỪNG** ở góc dưới bên phải màn hình (trên COSMIC), phím `Esc` (khi trang skyhand đang được chọn),
nói "dừng" hoặc "stop", hoặc phím tắt ở trên. **Khi trang báo "Đang kết nối lại", nói "dừng"
không có tác dụng** (không có ai nghe): hãy dùng STOP, `Esc` hoặc phím tắt.

- Với cú bấm bạn duyệt, nếu phần hình bạn đã xem thay đổi thì skyhand không bấm và cho model xem lại hình mới. Vì
  vậy nó khó bấm vào chỗ có video hay hoạt hình đang chạy: hãy tạm dừng video, hoặc tự bấm.
- **Đeo tai nghe** nếu skyhand tự nghe tiếng của chính nó.
- skyhand không gửi phím vào chính cửa sổ của nó (nhận ra được trên COSMIC): khi cửa sổ đó đang được chọn, nó
  chuyển sang cửa sổ bạn dùng trước đó, chưa gõ gì mà cho model xem hình mới rồi mới gõ. Không biết chắc phím sẽ vào đâu thì nó cũng không gõ.
- Nếu bạn tự mở cửa sổ skyhand trong lúc điều khiển đang bật (trên COSMIC), nó không tự thu nhỏ: thao tác chờ tới khi bạn sang cửa sổ khác, nói, nhắn tin
  hoặc bật lại điều khiển.
- Trong lúc model thao tác và 2 giây sau đó, ô nhắn tin bị khoá, để chữ model gõ nhầm vào đó không bị gửi như lời bạn.
- Gõ chữ là dán qua clipboard: **clipboard bị ghi đè** và vẫn giữ đoạn chữ đó sau khi dán.
- Sau 15 thao tác mà bạn không nói, không nhắn và không bấm **Cho phép**, skyhand bị chặn cho tới khi bạn nói hoặc nhắn tiếp. Ở mức Toàn quyền, giới hạn là 100 thao tác.

### Gõ thay vì nói

Khi phiên đang chạy, gõ vào ô **Tin nhắn** rồi nhấn Enter để ra lệnh mà không cần nói. Nút **Chỉ gõ chữ** bắt đầu
phiên không dùng micro; máy không có micro hoặc bạn không cho phép micro thì vẫn gõ được.

- Tin đã gõ **không bao giờ duyệt** thao tác rủi ro, kể cả khi đúng mã: chỉ giọng nói hoặc nút
  **Cho phép** mới duyệt được. Khi đang có yêu cầu duyệt, tin được nhận sẽ từ chối yêu cầu đó.
- Gõ "dừng" hoặc "stop" cũng tắt điều khiển.
- Tin bị từ chối nếu gửi trong lúc skyhand đang thao tác (và 2 giây sau đó), hoặc nếu trùng với chữ
  skyhand vừa gõ: như vậy model không tự gửi tin thay bạn được.
- Nút **Micro** và **Loa** cũng bị khóa trong lúc đó, để model không tự bật hay tắt chúng. Muốn tắt micro ngay thì bấm **Kết thúc**.

### Chạy như dịch vụ (tùy chọn)

`make setup` in ra lệnh cài `deploy/skyhand.service` làm dịch vụ systemd của người dùng. Khi
đó mã truy cập không vào log: link được ghi vào `$XDG_RUNTIME_DIR/skyhand/url` (chỉ bạn đọc
được). `make open` đợi dịch vụ tối đa 10 giây rồi mở trang qua file `open.html` cùng thư mục,
để mã không lộ trong danh sách tiến trình; nếu trình duyệt không đọc được file đó (ví dụ bản
Flatpak/Snap) thì tự chép link trong file `url`. Cả hai file bị xóa khi dịch vụ dừng, và mã
đổi mỗi lần dịch vụ khởi động lại. Xem log bằng `journalctl --user -u skyhand`:
mỗi sự kiện một dòng (trạng thái phiên, tên thao tác, kết quả, độ trễ), không có key, mã,
tiếng, hình hay chữ đã gõ. `GET /healthz` trả `{"ok":true}`.

### Lịch sử phiên

skyhand lưu chữ của mỗi phiên vào `$XDG_DATA_HOME/skyhand/history.db` (mặc định
`~/.local/share/skyhand/history.db`, chỉ bạn đọc được): lời bạn nói, lời model, thao tác,
kết quả duyệt, và điều khiển được bật hay tắt bởi cái gì. Tiếng, hình, API key và mã truy cập không được lưu. **Chữ mà model đã gõ vào
ứng dụng khác cũng nằm trong đó**, và file không được mã hóa. Đọc và xóa
bằng nút **Lịch sử**; chỉ xóa được khi điều khiển đang tắt.

## Duyệt thao tác rủi ro

Trừ mức Toàn quyền, các thao tác sau phải được bạn duyệt, do mã chương trình ép buộc chứ không phải do model tự
giác:

- chỉ ở mức Hỏi tất cả: mọi cú bấm chuột (trái, phải, giữa, bấm đúp), kéo thả, phím Space và phím `menu` (kể cả trong tổ hợp),
  phím Alt một mình hay cùng Shift, và mọi tổ hợp có Alt với phím chữ, số hoặc dấu (như Alt+S);
- phím Enter, Delete (kể cả dấu chấm ở bàn phím số), Shift+Insert;
- phím F1 đến F12, một mình hay trong tổ hợp (như Alt+F4, Alt+F2);
- phím Backspace sau khi skyhand đã chọn tất cả bằng Ctrl+A;
- mọi tổ hợp có Super/Meta;
- mọi tổ hợp có Ctrl (kể cả Ctrl+V), trừ Ctrl cộng đúng một phím trong `C A F L T Z Y Tab`
  và Ctrl+Shift+Tab;
- bấm chuột giữa;
- gõ đoạn chữ có xuống dòng hoặc ký tự điều khiển khác (trừ tab).

Một số phím bị chặn hẳn ở mọi mức, không duyệt được: SysRq, các phím nguồn/ngủ, Alt+PrintScreen, và
Ctrl+Alt cộng Delete, Backspace hoặc F1 đến F12.

### Mức quyền

Nút ở góc trên bên phải cho biết mức đang dùng và để đổi mức. Mức được nhớ cho các lần sau.

| Mức | Hỏi trước | Bật điều khiển |
| --- | --- | --- |
| **Hỏi tất cả** | mọi thao tác trong danh sách trên | bạn tự bật |
| **Cần thiết** (mặc định) | như trên, nhưng bấm chuột, kéo thả, Space, `menu`, Alt một mình hoặc cộng chữ, số, dấu thì chạy luôn (bấm chuột giữa vẫn hỏi) | bạn tự bật |
| **Toàn quyền** | không hỏi gì, kể cả Enter, phím tắt và đoạn chữ nhiều dòng | tự bật khi bắt đầu phiên; bạn vẫn tắt được, và đã tắt thì không tự bật lại trong phiên đó |

Ở Cần thiết và Toàn quyền, model có thể bấm nhầm, hoặc bị chữ trên màn hình lừa bấm "Gửi", "Xóa", "Thanh toán" mà bạn không kịp ngăn.
Các cú bấm không hỏi cũng ít được kiểm tra hơn: ở Cần thiết, skyhand chỉ dừng lại một lần nếu chỗ sắp bấm đã bị một thứ khác hẳn che mất;
nút đổi chữ mà vẫn ở chỗ cũ thì nó không nhận ra. Ở Toàn quyền chỉ kiểm tra chỗ vừa bị cửa sổ skyhand che.

Chỉ bạn nâng mức được, do máy chủ kiểm tra: điều khiển phải đang tắt (lúc đó model không bấm được gì) và đã qua 2 giây từ thao tác cuối.
Vì vậy bảng chọn mức tạm dừng điều khiển khi mở, và bật lại khi bạn chọn xong. Hạ mức thì lúc nào cũng được.

Mức nằm trong `$XDG_CONFIG_HOME/skyhand/settings.json` (mặc định `~/.config/skyhand/settings.json`), dạng
`{"level": "ask", "signature": "…"}` (`ask`, `needed` hoặc `full`), ký bằng một khóa ngẫu nhiên trong `settings.key` cạnh nó. Chưa có cả hai
file thì là Cần thiết; file bị sửa tay, hỏng hoặc thiếu một trong hai thì là Hỏi tất cả. Nhờ vậy model không nâng được mức bằng cách sửa file
trong trình soạn thảo. Chữ ký **không** chặn được chương trình chạy dưới tài khoản của bạn, kể cả lệnh mà model gõ vào terminal và bạn cho phép.
Muốn đặt mức từ dòng lệnh thì chạy lệnh này trong thư mục mã nguồn rồi mở lại skyhand:

```sh
uv run python -c "import os; from skyhand.config import save_level, settings_path; save_level(settings_path(os.environ), 'full')"
```

### Duyệt một yêu cầu

Với bấm chuột và kéo thả, trang cắt từ hình màn hình ra chỗ sắp bấm và đánh dấu đúng điểm đó (kéo thả thì cả hai đầu); không có
hình thì không duyệt được. Trước khi bấm, skyhand ẩn bảng hỏi rồi so đúng phần hình bạn đã xem với màn hình lúc đó: nếu có gì khác, nó không bấm.
Vì vậy đồng hồ, hoạt hình, con trỏ chuột (nếu có trong hình) hay chính cửa sổ skyhand nằm trong phần hình đó cũng có thể làm nó không bấm và phải hỏi lại.

Trang skyhand hiện đúng phím hoặc đoạn chữ sẽ gửi, kèm một mã số. Trang hiện cả chữ mà skyhand đã gõ từ lần
Enter trước, và riêng phần gõ trước lần đó (tối đa 2.000 ký tự cuối, vì Enter có thể đã vào một cửa sổ khác), để bạn biết thao tác sẽ gửi gì (chữ nhấn từng phím được ghi theo bàn phím kiểu Mỹ, và trang báo khi các phím sửa chữ có thể đã làm nó khác đi; skyhand không biết bạn tự gõ thêm gì hay con trỏ đang ở cửa sổ nào). Không trả lời trong 30
giây là từ chối. Có hai cách duyệt:

1. **Bằng giọng nói** (nên dùng, vì không làm mất focus của cửa sổ đích): nói đúng
   "**cho phép 7**" hoặc "**đồng ý 7**" (thay 7 bằng mã đang hiện) rồi im lặng khoảng 1,5
   giây. Nói "**không**" hoặc "**từ chối**" để từ chối; nói sang chuyện khác cũng có thể đóng
   yêu cầu. Lời nói bắt đầu trong lúc model
   đang phát tiếng (và 1 giây sau đó) không duyệt được: trang sẽ nhắc bạn nói lại hoặc bấm nút.
   Khi không chắc bạn nói từ lúc nào, trang cũng nhắc như vậy, tới 4 giây sau khi model im. Nếu
   chính model nói ra "cho phép" hoặc "đồng ý" khi yêu cầu đang mở hoặc ngay trước đó, yêu cầu
   ấy chỉ duyệt được bằng nút và trang bỏ câu cần nói. Sau 2 lần đọc sai mã (tính cả các phiên trước) thì chỉ còn duyệt được
   bằng nút, cho tới khi khởi động lại skyhand.
2. **Bằng nút "Cho phép"**: bấm vào trang skyhand làm cửa sổ đích mất focus, nên sau khi bấm
   bạn có **3 giây để bấm lại vào cửa sổ cần thao tác**. Với bấm chuột và kéo thả, 3 giây đó là để đưa cửa sổ cần bấm ra trước
   nếu nó bị che; không bị che thì cứ để yên. Giữ im lặng trong lúc đếm ngược: nói chen vào có thể hủy thao tác.

Trên COSMIC, skyhand tự hiện lên khi cần duyệt và tự thu nhỏ trước khi thao tác, nên bạn không phải làm gì thêm với cửa sổ.
Phím và chữ bạn duyệt chỉ được gửi nếu cửa sổ đang chọn lúc hỏi lại được chọn; nếu không, skyhand không gửi gì. Vì việc hiện lên làm đóng menu hay trình
mở ứng dụng (launcher), model không nhấn được Enter trong đó ở mức cần duyệt, trừ khi cửa sổ skyhand vốn đã hiện sẵn bên cạnh; nó phải bấm chuột thay thế.
Nút **DỪNG** trên màn hình được dựng lại nếu bị mất; không hiện được thì trang báo cho bạn.

Trên hệ khác, hoặc khi mở trang trong trình duyệt, hãy đặt cửa sổ skyhand cạnh chỗ làm việc, đừng để nó che. Nhiều hệ không giữ cửa sổ skyhand luôn ở trên, nên cũng đừng để nó bị che
kín: yêu cầu duyệt chỉ hiện trong cửa sổ đó. Nếu lúc bạn duyệt bằng giọng nói mà skyhand đang che chỗ sắp bấm thì nó sẽ không bấm.

## Kiểm tra lần đầu

Làm theo thứ tự này.

### 1. Con trỏ

```sh
uv run python scripts/check_pointer.py
```

Con trỏ thật lần lượt tới 5 điểm (bốn điểm gần góc và điểm giữa), cách nhau 2 giây, không
bấm gì. Kiểm tra bằng mắt là nó đến đúng chỗ.

### 2. Độ chính xác khi bấm

```sh
uv run python scripts/check_grounding.py
```

Mở <http://127.0.0.1:8766/> trong một cửa sổ riêng, nhấn F11. Trong skyhand (đã bật điều
khiển, ở mức **Cần thiết** để không phải duyệt 10 lần) nói: "Bấm lần lượt các nút từ 1 đến 10" (trang này và các script chỉ có tiếng Anh). Đừng tự bấm vào trang: mỗi cú bấm được tính
là một lượt. **Đạt khi đúng ít nhất 8/10.**

### 3. Duyệt bằng giọng nói

Mở một trình soạn văn bản trống, đặt cạnh cửa sổ skyhand sao cho đọc được mã mà trình soạn
vẫn đang được chọn. Bật điều khiển, nói "Nhấn phím Enter", rồi nói "cho phép <mã>". Con trỏ
phải xuống dòng.

Gemini hủy lệnh đang chờ ngay khi nghe bạn nói; skyhand vẫn giữ yêu cầu duyệt để đọc hết câu
trả lời. Để kiểm tra với Gemini thật mà không động tới chuột, phím hay màn hình (dùng giọng
tổng hợp, tốn một ít hạn mức API):

```sh
uv run python scripts/probe_approval.py --language vi                  # phím Enter
uv run python scripts/probe_approval.py --language vi --action click   # bấm chuột
```

### 4. Tỉ lệ thành công

```sh
uv run python scripts/eval.py --yes-control-my-mouse
```

Chạy 30 việc (`eval/tasks.json`) trên một trang đo toàn màn hình và in tỉ lệ đạt cùng trung vị
thời gian. Script **điều khiển chuột và bàn phím thật**, gửi hình màn hình có trang đo cho
Gemini (tốn hạn mức API) và ghi đè clipboard. Tắt skyhand trước, vì script dùng cùng cổng,
và bật Không làm phiền (Do Not Disturb) để không có thông báo nào che trang.
Thêm `--only click-save,type-name` để chỉ chạy vài việc. Script chạy ở mức Cần thiết, vì trang đo tự xác nhận từng chỗ bấm.

Dừng bằng cách nhấn phím bất kỳ, bấm chuột, hoặc gọi `/api/stop`. Script cũng tự dừng khi trang
đo không xác nhận được là con trỏ hay bàn phím đang ở trong trang. Wayland không cho biết cửa
sổ nào nằm dưới con trỏ, nên chỉ có trang đo tự báo: nếu một cửa sổ khác bật lên đúng trong
khoảng 0,1 giây giữa lúc xác nhận và lúc bấm, thao tác đó vẫn rơi vào cửa sổ ấy.

## Rủi ro còn lại

skyhand giảm rủi ro chứ không loại bỏ. Hãy ngồi trước máy khi bật điều khiển.

- **Model nhìn thấy màn hình, kể cả mã duyệt.** Mã chỉ chống việc duyệt nhầm do lời nói đến
  muộn hoặc vô tình, không chống được một model biết mã rồi phát ra câu duyệt qua loa.
- **Không phải thao tác nguy hiểm nào cũng bị hỏi.** Phím chữ, số và mũi tên đứng một mình, Alt+Tab, Alt cộng mũi tên,
  cuộn, và gõ chữ không xuống dòng thì không hỏi, dù một số ứng dụng làm việc ngay khi nhận các phím đó (ví dụ `y` để đồng ý
  trong terminal, hay phím tắt một chữ cái của trang web). Ở Hỏi tất cả, model được dặn
  gọi thao tác ngay và để skyhand hỏi; vì vậy với các phím không bị hỏi này nó cũng không hỏi bằng lời. Ở Cần thiết, model được dặn hỏi
  bằng lời trước khi xóa, gửi hay thanh toán, nhưng đó chỉ là lời dặn: Alt cộng chữ, phím `menu`, và bấm chuột lên "Gửi", "Xóa", "Thanh toán" thì skyhand không chặn lại để hỏi.
- **Toàn quyền là không có ai duyệt.** Model nhấn Enter, xóa, gửi, thanh toán, chạy lệnh trong terminal mà không hỏi, kể cả khi nó hiểu sai
  hoặc bị chữ trên màn hình lừa. Mức này được nhớ, nên phiên sau cũng vậy và điều khiển tự bật. Chỉ còn STOP, `Esc`, "dừng", phím tắt và giới hạn 100 thao tác.
- **Duyệt là duyệt cú bấm, không phải kết quả.** Hình chỉ cho thấy chỗ sẽ bấm; nút có thể ghi một đằng làm một nẻo. Phím Space và Enter
  tác động lên ô đang được chọn, mà skyhand không biết đó là ô nào.
- **Tiếng vọng từ loa.** Micro có thể thu lại giọng model. Ngoài việc ảnh hưởng tới duyệt
  bằng giọng nói, tiếng vọng được tính là lời bạn nói nên đặt lại giới hạn số thao tác. Hãy
  đeo tai nghe.
- **Model vẫn có thể nói sai là đã xong.** Sau mỗi thao tác, model chỉ được báo là phím hay cú bấm đã gửi đi, kèm hình mới, và được dặn
  phải thấy kết quả rồi mới nói. Đó là lời dặn, không phải khoá: hãy tự nhìn lại những việc quan trọng.
- **Prompt injection chỉ được giảm bớt, không bị loại trừ.** Chữ trên màn hình (trang web,
  email, tài liệu) có thể xúi model làm việc bạn không yêu cầu.
- **Không có hộp thoại nào chặn việc xem màn hình.** Trong ứng dụng trên COSMIC, bấm **Bắt đầu** là đủ để hình màn hình được gửi đi.
  Chỉ trang skyhand có mã truy cập mới mở được phiên.
- **Chương trình khác trên máy** chạy dưới tài khoản của bạn đã nằm ngoài phạm vi bảo vệ.

## Phát triển

```sh
make dev      # dựng lại trang khi sửa (tải lại tab); sửa Python thì chạy lại
make lint test build
make app      # chạy ứng dụng desktop từ mã nguồn
make package  # dựng .deb và AppImage vào dist/packages, rồi kiểm tra chúng
```

`make app` không đọc `.env` của repo: như bản đã cài, ứng dụng dùng `~/.config/skyhand/.env`,
nơi Cài đặt lưu API key.

Muốn đóng góp, xem [CONTRIBUTING.md](CONTRIBUTING.md); báo lỗi bảo mật, xem [SECURITY.md](SECURITY.md); các thay đổi nằm trong [CHANGELOG.md](CHANGELOG.md) (đều bằng tiếng Anh).

`make package` cần `make setup` trước. Bước kiểm tra mở cả hai gói, tìm `.env`, API key, lịch sử lọt
vào, và chạy máy chủ trong gói vài giây (không bật điều khiển). Máy không có `/dev/uinput` thì bước này báo lỗi;
khi đó dùng `make package CHECK_FLAGS=--without-input`.

Kiểm tra lỗ hổng trong thư viện:

```sh
for dir in web desktop site; do (cd $dir && npm audit --audit-level=high); done
uv export --no-hashes --no-emit-project --all-groups -q > requirements.audit.txt
uvx pip-audit -r requirements.audit.txt; rm requirements.audit.txt
```
