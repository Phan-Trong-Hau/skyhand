/**
 * Every word on the landing pages, as HTML: Vietnamese inside English text is marked with `lang`.
 * Claims must match what the app does: see README.md. Say each thing once, on one page.
 */
export type Lang = "vi" | "en";

const vi = {
  skip: "Tới nội dung chính",
  nav: { label: "Các trang", menu: "Mục lục", language: "Ngôn ngữ", docs: "Tài liệu" },
  pages: {
    home: {
      nav: "Trang đầu",
      title: "skyhand: điều khiển máy tính Linux bằng lời nói",
      description: "Ứng dụng mã nguồn mở cho Linux: bạn nói hoặc gõ, skyhand dùng chuột và bàn phím giúp bạn.",
    },
    try: {
      nav: "Dùng thử",
      title: "Dùng thử · skyhand",
      description: "Thử giao diện thật của skyhand ngay trong trình duyệt, với một máy tính giả.",
    },
    features: {
      nav: "Tính năng",
      title: "Tính năng · skyhand",
      description: "skyhand nhìn màn hình, dùng chuột và bàn phím ra sao, và nó chưa làm tốt chỗ nào.",
    },
    safety: {
      nav: "An toàn",
      title: "An toàn · skyhand",
      description: "Ba mức quyền, những thao tác phải hỏi trước, và cách dừng skyhand ngay lập tức.",
    },
    privacy: {
      nav: "Riêng tư",
      title: "Riêng tư · skyhand",
      description: "Những gì skyhand gửi tới Google và những gì ở lại trên máy bạn.",
    },
    install: {
      nav: "Cài đặt",
      title: "Cài đặt · skyhand",
      description: "Cài skyhand bằng gói .deb, AppImage hoặc từ mã nguồn, rồi chạy lần đầu.",
    },
  },
  hero: {
    title: ["Điều khiển", "máy tính bằng", "lời nói"],
    text: "Bạn nói hoặc gõ việc cần làm. skyhand di chuột, bấm và gõ thay bạn.",
    install: "Cài đặt",
    github: "GitHub",
    heard: "Mở trình soạn thảo và gõ xin chào giúp mình.",
  },
  story: {
    title: "Ba bước, một vòng",
    steps: [
      ["Nói", "Nói việc cần làm, hoặc gõ."],
      ["Nhìn", "Gemini Live xem hình màn hình của bạn."],
      ["Làm", "skyhand di chuột, bấm và gõ."],
    ],
  },
  more: {
    title: "Xem kỹ hơn",
    items: {
      try: "Giao diện thật, chạy với một máy tính giả.",
      features: "Dùng được ứng dụng bất kỳ mà không cần hỗ trợ riêng.",
      safety: "Nó điều khiển chuột và bàn phím thật. Bạn chọn khi nào nó phải hỏi.",
      privacy: "Giọng nói và màn hình của bạn được gửi tới Google.",
      install: "Gói .deb, AppImage hoặc mã nguồn, cho Linux.",
    },
  },
  demo: {
    title: "Thử ngay tại đây",
    text: "Chọn một việc, duyệt hoặc từ chối, rồi thử bấm STOP.",
    badge: "Mô phỏng",
    note: "Không có AI, không dùng micro và không gửi gì đi.",
    pick: "Chọn một việc",
    jobs: { write: "Gõ lời chào", search: "Tìm món phở", remove: "Xoá ghi chú cũ" },
    frame: "Cửa sổ skyhand, bản mô phỏng",
    stop: "Dừng ngay, nút trên màn hình giả",
    moments: {
      ready: "Chọn một việc ở trên, hoặc gõ vào cửa sổ skyhand.",
      arm: "Bật “Cho phép điều khiển” trong cửa sổ skyhand để nó làm tiếp.",
      working: "skyhand đang làm. Bấm STOP lúc nào cũng được.",
      approve: "Bước này phải hỏi trước. Chọn “Cho phép” hoặc “Từ chối”.",
      countdown: "Đã cho phép. Bạn còn 3 giây để đổi ý bằng STOP.",
      done: "Xong. Hãy thử việc khác, hoặc đổi mức quyền ở góc trên cửa sổ.",
      refused: "Bạn đã từ chối, nên bước đó không được làm.",
      stopped: "Đã dừng. Chỉ bạn mới bật lại được điều khiển.",
      ended: "Phiên đã kết thúc. Bấm “Bắt đầu” để mở phiên mới.",
      unknown: "Bản mô phỏng chỉ biết ba việc ở trên.",
    },
    screen: {
      none: "Màn hình giả: chưa mở ứng dụng nào.",
      notes: "Màn hình giả: ứng dụng ghi chú đang mở.",
      browser: "Màn hình giả: trình duyệt đang mở.",
    },
    alt: "Cửa sổ skyhand với dữ liệu mẫu: danh sách thao tác, quả cầu báo trạng thái, cuộc trò chuyện và nút STOP màu đỏ.",
  },
  states: {
    title: "Quả cầu cho biết nó đang làm gì",
    legend: "Trạng thái",
    items: [
      ["listening", "Nghe", "Đến lượt bạn."],
      ["speaking", "Nói", "Đang trả lời. Muốn ngắt lời thì cứ nói."],
      ["acting", "Làm", "Đang dùng chuột hoặc bàn phím."],
      ["waiting", "Chờ duyệt", "Cần bạn đồng ý mới làm tiếp."],
    ],
  },
  what: {
    title: "Dùng máy như bạn vẫn dùng",
    cards: [
      ["Nhìn", "Mỗi giây tối đa một hình màn hình, và thêm một hình sau mỗi thao tác."],
      ["Dùng chuột", "Di chuột, bấm, bấm đúp, kéo thả và cuộn."],
      ["Dùng bàn phím", "Gõ cả câu tiếng Việt có dấu và nhấn phím tắt."],
    ],
    typed: "xin chào",
    keys: {
      label: "Bàn phím để bấm thử",
      hint: "Bấm phím, hoặc cứ gõ",
      note: "Bấm thử đi: chữ bạn gõ chỉ nằm trên trang này.",
      readout: "Chữ đã gõ",
      sound: "Tiếng phím và chuột",
      skip: "Bỏ qua các phím",
      names: { esc: "Esc, xoá hết", back: "Xoá lùi", ",": "Dấu phẩy", " ": "Dấu cách", ".": "Dấu chấm" },
    },
    moreTitle: "Theo cách của bạn",
    more: [
      ["Gõ thay vì nói", "Tắt micro và nhắn cho skyhand."],
      ["Ngắt lời", "Nói chen vào là nó ngừng để nghe."],
      ["Chỉ xem", "Tắt điều khiển thì nó chỉ nhìn và trả lời."],
      ["Lịch sử", "Đọc lại lời đã nói và thao tác đã làm."],
    ],
  },
  safety: {
    title: "Bạn chọn khi nào skyhand phải hỏi",
    text: "Nó điều khiển chuột và bàn phím thật. Hãy ngồi trước máy khi bật điều khiển.",
    alt: "Hộp hỏi duyệt của skyhand với dữ liệu mẫu: phím enter, câu cần nói “cho phép 7”, nút Từ chối và nút Cho phép.",
    points: [
      ["Duyệt bằng giọng nói hoặc nút", "Nói “cho phép” kèm mã số đang hiện, hoặc bấm nút. Sau 30 giây không trả lời là từ chối."],
      ["Thấy trước chỗ sắp bấm", "Hộp hỏi đánh dấu đúng điểm sẽ bấm. Nếu chỗ đó đổi khác, skyhand không bấm."],
      ["Dừng ngay", "Bấm STOP, nhấn Esc trong cửa sổ skyhand, nói “dừng”, hoặc dùng phím tắt của riêng bạn."],
      ["Không tự làm mãi", "Sau 15 thao tác, hoặc 100 ở mức Toàn quyền, nó chờ bạn nói, nhắn hoặc bấm Cho phép."],
    ],
    levels: {
      title: "Ba mức quyền",
      items: [
        ["Hỏi tất cả", "Hỏi trước cả mỗi cú bấm chuột."],
        ["Cần thiết", "Mức mặc định. Tự bấm chuột, hỏi trước Enter, Delete và phần lớn phím tắt."],
        ["Toàn quyền", "Không hỏi gì, kể cả khi xoá, gửi và thanh toán. Tự bật điều khiển khi bắt đầu phiên."],
      ],
      note: "Chỉ bạn nâng được mức, AI thì không.",
      link: "Danh sách đầy đủ",
    },
    open: {
      title: "Những gì không bị khoá ở mức Cần thiết",
      items: [
        "Bấm chuột, kể cả lên nút “Gửi” hay “Xoá”, và kéo thả",
        "Phím Backspace, trừ khi vừa chọn tất cả bằng Ctrl+A",
        "Phím chữ, số, mũi tên, Space, và Alt cộng phím chữ",
        "Gõ chữ trên một dòng",
      ],
      note: "Gemini được dặn phải hỏi trước khi xoá, gửi hay thanh toán. Đó là lời dặn, không phải khoá.",
    },
  },
  privacy: {
    title: "Màn hình và giọng nói của bạn được gửi tới Google",
    text: "Gemini Live chạy trên máy chủ của Google. Với gói miễn phí, Google dùng dữ liệu đó để cải thiện sản phẩm.",
    out: {
      title: "Rời khỏi máy",
      items: ["Giọng nói khi micro bật", "Hình toàn màn hình, trong lúc có phiên", "Tin nhắn bạn gõ", "Trên COSMIC: tên và tiêu đề cửa sổ đang dùng, sau mỗi thao tác"],
      note: "Hãy đóng trình quản lý mật khẩu, tệp bí mật và các cuộc trò chuyện riêng trước. Trên COSMIC, bấm “Bắt đầu” là skyhand xem màn hình ngay, không có hộp thoại.",
    },
    kept: {
      title: "Lưu trên máy bạn",
      items: ["Chữ của các phiên cũ, gồm cả chữ skyhand đã gõ giúp bạn", "Khoá API Gemini của bạn"],
      note: "Không lưu tiếng và hình. Lịch sử không được mã hoá, và chương trình khác của bạn đọc được.",
    },
    alt: "Màn hình lịch sử của skyhand với dữ liệu mẫu: danh sách phiên cũ, lời nói, thao tác và nút xoá.",
  },
  install: {
    title: "Cài đặt",
    text: "Nếu không chắc, hãy dùng gói .deb.",
    none: ["Chưa có bản phát hành", "Trong lúc chờ, bạn tự dựng gói."],
    out: ["Phiên bản", "Tải về, kiểm tra rồi cài."],
    releases: "Các bản phát hành",
    needs: ["Máy x86-64", "Phiên Wayland, một màn hình", "Khoá API Gemini"],
    tried: "Mới thử trên Pop!_OS 24.04 (COSMIC).",
    needsLabel: "Yêu cầu",
    method: "Cách cài",
    get: {
      build: ["Dựng gói", "Cần git, make, binutils, uv, npm và Node.js 22.22.2+, 24.15+ hoặc 26+."],
      download: ["Tải về và kiểm tra", "Lưu cả hai tệp vào một thư mục rồi chạy lệnh này ở đó. Lệnh phải in ra tên tệp kèm OK."],
      links: { deb: "Tải gói .deb", appImage: "Tải AppImage", sums: "Tải SHA256SUMS" },
    },
    ways: {
      deb: {
        name: "Gói .deb",
        hint: "Nên dùng cho Pop!_OS 24.04.",
        steps: [
          ["Cài gói", "Từ đó mọi chương trình trong phiên đăng nhập của bạn đều giả lập được chuột và bàn phím."],
          ["Mở và kiểm tra", "Mở skyhand từ trình mở ứng dụng. Lệnh này cho biết còn thiếu gì, như khoá API."],
        ],
      },
      appImage: {
        name: "AppImage",
        hint: "Chạy được mà không cài gói. Không chạy trên Ubuntu 24.04 mặc định, vì hệ này chặn user namespace.",
        steps: [
          ["Cho phép chạy rồi mở", "Nếu máy còn thiếu gì, skyhand hiện các lệnh cần chạy."],
          ["Kiểm tra", "Lệnh này cho biết còn thiếu gì, như khoá API."],
        ],
      },
      source: {
        name: "Mã nguồn",
        hint: "Để sửa mã, hoặc dùng trong trình duyệt. Cần git, make, uv, npm và Node.js 22.22.2+, 24.15+ hoặc 26+.",
        steps: [
          ["Tải về và chuẩn bị", "Bước này không dùng sudo."],
          ["Cấp quyền chuột và bàn phím", "Sau đó mọi chương trình trong phiên đăng nhập của bạn đều giả lập được chuột và bàn phím."],
          ["Kiểm tra và chạy", "Mở đúng đường link được in ra. Đừng gửi link đó cho ai."],
        ],
      },
    },
    next: {
      title: "Lần chạy đầu",
      key: ["Thêm khoá API", "Dán khoá vào Cài đặt.", "Tạo khoá ở Google AI Studio"],
      level: ["Chọn mức quyền", "Mặc định là Cần thiết. Cẩn thận nhất là Hỏi tất cả.", "So sánh các mức"],
      stop: ["Gán phím dừng khẩn cấp", "Trong cài đặt phím tắt của COSMIC, thêm một phím tắt chạy lệnh này."],
      start: ["Bắt đầu một phiên", "Bấm “Bắt đầu” rồi nói hoặc gõ. Bật “Cho phép điều khiển” khi muốn skyhand thao tác.", "Trong trình duyệt, hãy chia sẻ toàn màn hình, nếu không skyhand sẽ bấm sai chỗ."],
    },
    more: {
      title: "Tài liệu",
      links: [["update/", "Cập nhật và gỡ"], ["troubleshooting/", "Xử lý sự cố"]],
    },
    command: "lệnh",
    copy: "Chép",
    copied: "Đã chép",
  },
  limits: {
    title: "Giới hạn",
    items: [
      ["Mới thử trên một hệ", "Pop!_OS COSMIC với một màn hình. Có nhiều màn hình thì không bật điều khiển được."],
      ["Có thể bấm nhầm", "AI đoán vị trí từ hình ảnh, và có lúc hiểu sai ý bạn."],
      ["Có thể bị chữ trên màn hình lừa", "Một trang web hay email có thể xúi AI làm việc bạn không yêu cầu. skyhand giảm được rủi ro này, không loại bỏ được."],
      ["Cần đeo tai nghe", "Tiếng vọng từ loa làm hỏng việc duyệt bằng giọng nói và có thể đặt lại giới hạn số thao tác."],
      ["Ghi đè clipboard", "skyhand gõ chữ bằng cách dán."],
      ["Có lúc nói “dừng” không có tác dụng", "Khi micro tắt hoặc đang kết nối lại, hãy dùng STOP, Esc hoặc phím tắt."],
      ["Chỉ có hai ngôn ngữ", "Tiếng Anh và tiếng Việt, đổi trong Cài đặt."],
      ["Không nối tiếp phiên cũ", "Phiên mới không nhớ phiên trước."],
    ],
  },
  footer: { license: "Giấy phép MIT", source: "Mã nguồn", issues: "Báo lỗi", limits: "Giới hạn" },
};

export type Copy = typeof vi;

const en: Copy = {
  skip: "Skip to main content",
  nav: { label: "Pages", menu: "Menu", language: "Language", docs: "Docs" },
  pages: {
    home: {
      nav: "Home",
      title: "skyhand: control your Linux computer by voice",
      description: "An open-source Linux app: you speak or type, and skyhand uses the mouse and keyboard for you.",
    },
    try: {
      nav: "Try it",
      title: "Try it · skyhand",
      description: "Try skyhand's real interface in your browser, on a pretend computer.",
    },
    features: {
      nav: "Features",
      title: "Features · skyhand",
      description: "How skyhand sees the screen and uses the mouse and keyboard, and where it falls short.",
    },
    safety: {
      nav: "Safety",
      title: "Safety · skyhand",
      description: "Three permission levels, the actions that wait for your approval, and how to stop skyhand at once.",
    },
    privacy: {
      nav: "Privacy",
      title: "Privacy · skyhand",
      description: "What skyhand sends to Google, and what stays on your computer.",
    },
    install: {
      nav: "Install",
      title: "Install · skyhand",
      description: "Install skyhand as a .deb, as an AppImage or from source, and run it for the first time.",
    },
  },
  hero: {
    title: ["Control your", "computer with", "your voice"],
    text: "Say or type what you need done. skyhand moves the mouse, clicks and types for you.",
    install: "Install",
    github: "GitHub",
    heard: "Open the text editor and type hello for me.",
  },
  story: {
    title: "Three steps, one circle",
    steps: [
      ["Speak", "Say what you need, or type it."],
      ["Look", "Gemini Live looks at pictures of your screen."],
      ["Act", "skyhand moves the mouse, clicks and types."],
    ],
  },
  more: {
    title: "Look closer",
    items: {
      try: "The real interface, on a pretend computer.",
      features: "It works in any app, without special support.",
      safety: "It controls your real mouse and keyboard. You choose when it has to ask.",
      privacy: "Your voice and your screen are sent to Google.",
      install: "A .deb, an AppImage or the source, for Linux.",
    },
  },
  demo: {
    title: "Try it here",
    text: "Pick a task, allow or deny it, then try STOP.",
    badge: "Simulation",
    note: "No AI and no microphone, and it sends nothing.",
    pick: "Pick a task",
    jobs: { write: "Type a greeting", search: "Search for pho", remove: "Delete the old note" },
    frame: "The skyhand window, simulated",
    stop: "Stop at once, the button on the pretend screen",
    moments: {
      ready: "Pick a task above, or type in the skyhand window.",
      arm: "Turn on “Allow control” in the skyhand window and it will go on.",
      working: "skyhand is working. You can press STOP at any time.",
      approve: "It has to ask before this step. Choose “Allow” or “Deny”.",
      countdown: "Allowed. You have 3 seconds to change your mind with STOP.",
      done: "Done. Try another task, or change the permission level at the top of the window.",
      refused: "You refused, so that step was not done.",
      stopped: "Stopped. Only you can turn control back on.",
      ended: "The session has ended. Press “Start” for a new one.",
      unknown: "The simulation knows only the three tasks above.",
    },
    screen: {
      none: "Pretend screen: no app is open.",
      notes: "Pretend screen: a notes app is open.",
      browser: "Pretend screen: a browser is open.",
    },
    alt: "The skyhand window with sample data, in Vietnamese: a list of actions, the orb showing its state, the conversation and a red STOP button.",
  },
  states: {
    title: "The orb shows what it is doing",
    legend: "State",
    items: [
      ["listening", "Listening", "Your turn."],
      ["speaking", "Speaking", "Answering. To interrupt, start talking."],
      ["acting", "Acting", "Using the mouse or the keyboard."],
      ["waiting", "Asking", "Needs your approval before going on."],
    ],
  },
  what: {
    title: "It uses the computer the way you do",
    cards: [
      ["Sees", "At most one picture of the screen a second, and one more after each action."],
      ["Uses the mouse", "Moves, clicks, double-clicks, drags and scrolls."],
      ["Uses the keyboard", "Types whole sentences, accents included, and presses shortcuts."],
    ],
    typed: "hello",
    keys: {
      label: "A keyboard to try",
      hint: "Press a key, or just type",
      note: "Give it a try: what you type stays on this page.",
      readout: "What you typed",
      sound: "Key and mouse sounds",
      skip: "Skip the keys",
      names: { esc: "Esc, clear all", back: "Backspace", ",": "Comma", " ": "Space", ".": "Full stop" },
    },
    moreTitle: "On your terms",
    more: [
      ["Type instead", "Turn the microphone off and send messages."],
      ["Interrupt", "Talk over it and it stops to listen."],
      ["Only watch", "With control off, it only looks and answers."],
      ["History", "Reread what was said and done."],
    ],
  },
  safety: {
    title: "You choose when skyhand has to ask",
    text: "It controls your real mouse and keyboard. Stay at the computer while control is on.",
    alt: "skyhand's approval dialog with sample data, in Vietnamese: the enter key, a phrase to say that ends in the number 7, and buttons to refuse or allow.",
    points: [
      ["Approve by voice or button", "Say “allow” and the number on screen, or press the button. No answer within 30 seconds means no."],
      ["See the target first", "The dialog marks the exact point. If that spot changes, skyhand does not click."],
      ["Stop at once", "Press STOP, hit Esc in the skyhand window, say “stop”, or use a shortcut of your own."],
      ["No endless runs", "After 15 actions, or 100 at the Full level, it waits until you speak, write or press Allow."],
    ],
    levels: {
      title: "Three permission levels",
      items: [
        ["Ask for everything", "Asks before each click too."],
        ["When needed", "The default. Clicks by itself; asks before Enter, Delete and most shortcuts."],
        ["Full", "Asks for nothing, even to delete, send or pay. Turns control on by itself when a session starts."],
      ],
      note: "Only you can raise the level, not the AI.",
      link: "The full list",
    },
    open: {
      title: "Not locked at When needed",
      items: [
        "Clicks, even on a “Send” or “Delete” button, and drags",
        "Backspace, unless everything was just selected with Ctrl+A",
        "Letters, numbers, arrows, Space, and Alt with a letter",
        "Typing a single line of text",
      ],
      note: "Gemini is told to ask before deleting, sending or paying. That is an instruction, not a lock.",
    },
  },
  privacy: {
    title: "Your screen and voice are sent to Google",
    text: "Gemini Live runs on Google's servers. On the free tier, Google uses that data to improve its products.",
    out: {
      title: "Leaves your computer",
      items: ["Your voice, while the microphone is on", "Pictures of the whole screen, during a session", "Messages you type", "On COSMIC: the name and title of the active window, after each action"],
      note: "Close your password manager, secret files and private conversations first. On COSMIC, skyhand sees the screen as soon as you press “Start”, with no dialog.",
    },
    kept: {
      title: "Saved on your computer",
      items: ["The text of past sessions, including what skyhand typed for you", "Your Gemini API key"],
      note: "No sound or pictures are saved. The history is not encrypted, and your other programs can read it.",
    },
    alt: "skyhand's history screen with sample data, in Vietnamese: a list of past sessions, what was said and done, and delete buttons.",
  },
  install: {
    title: "Install",
    text: "If you are not sure, take the .deb.",
    none: ["No release yet", "Until the first one, build the packages yourself."],
    out: ["Version", "Download it, verify it, install it."],
    releases: "Releases",
    needs: ["An x86-64 computer", "A Wayland session, one monitor", "A Gemini API key"],
    tried: "Tried only on Pop!_OS 24.04 (COSMIC).",
    needsLabel: "Requirements",
    method: "How to install",
    get: {
      build: ["Build the packages", "You need git, make, binutils, uv, npm and Node.js 22.22.2+, 24.15+ or 26+."],
      download: ["Download and verify", "Save both files in one folder and run this command there. It must print the file's name and OK."],
      links: { deb: "Download the .deb", appImage: "Download the AppImage", sums: "Download SHA256SUMS" },
    },
    ways: {
      deb: {
        name: ".deb package",
        hint: "Recommended for Pop!_OS 24.04.",
        steps: [
          ["Install it", "From then on, every program in your login session can simulate the mouse and keyboard."],
          ["Open and check", "Open skyhand from the app launcher. This command says what is still missing, such as the API key."],
        ],
      },
      appImage: {
        name: "AppImage",
        hint: "Runs without installing a package. It does not run on Ubuntu 24.04 by default, which blocks user namespaces.",
        steps: [
          ["Allow it to run, then open it", "If anything is missing, skyhand shows the commands to run."],
          ["Check", "This command says what is still missing, such as the API key."],
        ],
      },
      source: {
        name: "Source",
        hint: "To change the code, or to use a browser. You need git, make, uv, npm and Node.js 22.22.2+, 24.15+ or 26+.",
        steps: [
          ["Download and set up", "This step never uses sudo."],
          ["Allow mouse and keyboard access", "After that, every program in your login session can simulate the mouse and keyboard."],
          ["Check and run", "Open the exact link that is printed. Do not share it."],
        ],
      },
    },
    next: {
      title: "First run",
      key: ["Add an API key", "Paste the key in Settings.", "Create a key in Google AI Studio"],
      level: ["Choose the permission level", "The default is When needed. The most careful is Ask for everything.", "Compare the levels"],
      stop: ["Bind an emergency stop", "In COSMIC's keyboard shortcut settings, add a shortcut that runs this command."],
      start: ["Start a session", "Press “Start”, then speak or type. Turn on “Allow control” when skyhand may act.", "In a browser, share your entire screen, or skyhand will click in the wrong places."],
    },
    more: {
      title: "Documentation",
      links: [["update/", "Update and uninstall"], ["troubleshooting/", "Troubleshooting"]],
    },
    command: "commands",
    copy: "Copy",
    copied: "Copied",
  },
  limits: {
    title: "Limits",
    items: [
      ["Tried on one system only", "Pop!_OS COSMIC with one monitor. With more than one, control cannot be turned on."],
      ["It can aim at the wrong thing", "The AI judges positions from a picture, and sometimes misunderstands you."],
      ["On-screen text can mislead it", "A web page or email can talk the AI into something you never asked for. skyhand reduces this risk but cannot remove it."],
      ["You need headphones", "Echo from the speakers interferes with voice approval and can reset the action limit."],
      ["It overwrites the clipboard", "skyhand types by pasting."],
      ["Saying “stop” does not always work", "While the microphone is off or skyhand is reconnecting, use STOP, Esc or your shortcut."],
      ["Two languages only", "English and Vietnamese, chosen in Settings."],
      ["Sessions don't carry over", "A new session does not remember the last one."],
    ],
  },
  footer: { license: "MIT license", source: "Source code", issues: "Report a problem", limits: "Limits" },
};

export const COPY: Record<Lang, Copy> = { vi, en };
