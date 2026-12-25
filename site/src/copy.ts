/**
 * Every word on the page, as HTML: Vietnamese inside English text is marked with `lang`.
 * Claims must match what the app does: see README.md.
 */
export type Lang = "vi" | "en";

const vi = {
  title: "skyhand: điều khiển máy tính Linux bằng lời nói",
  description:
    "Ứng dụng mã nguồn mở cho Linux: nói hoặc gõ, Gemini Live nhìn màn hình rồi dùng chuột và bàn phím giúp bạn.",
  skip: "Tới nội dung chính",
  nav: {
    label: "Trong trang",
    items: [
      ["what", "Tính năng"],
      ["safety", "An toàn"],
      ["privacy", "Riêng tư"],
      ["install", "Cài đặt"],
    ],
    language: "Ngôn ngữ",
  },
  hero: {
    title: ["Điều khiển máy tính", "bằng lời nói"],
    text: "Bạn nói hoặc gõ việc cần làm. Gemini Live nhìn màn hình, rồi skyhand di chuột, bấm và gõ thay bạn.",
    install: "Cách cài đặt",
    github: "Xem trên GitHub",
    note: "Mã nguồn mở, giấy phép MIT. Dành cho Linux.",
    heard: "Mở trình soạn thảo và gõ xin chào giúp mình.",
  },
  session: {
    title: "Mỗi thao tác đều hiện ra trước mắt bạn",
    text: "Từng cú bấm và từng phím đã gửi được ghi lại trong cùng cửa sổ với cuộc trò chuyện. Viền vàng báo rằng skyhand đang được phép điều khiển.",
    alt: "Cửa sổ skyhand với dữ liệu mẫu: danh sách thao tác, quả cầu báo trạng thái, cuộc trò chuyện và nút STOP màu đỏ.",
  },
  states: {
    title: "Nhìn quả cầu là biết skyhand đang làm gì",
    text: "Màu của quả cầu đổi theo từng lúc, nên bạn không cần đọc chữ mới biết đến lượt ai. Thử chọn một trạng thái.",
    legend: "Trạng thái",
    items: [
      ["listening", "Nghe", "Đến lượt bạn. Micro đang mở."],
      ["speaking", "Nói", "Đang trả lời. Muốn ngắt lời thì cứ nói."],
      ["acting", "Làm", "Đang dùng chuột hoặc bàn phím."],
      ["waiting", "Chờ duyệt", "Cần bạn đồng ý mới làm tiếp."],
    ],
  },
  what: {
    title: "Dùng máy như bạn vẫn dùng",
    text: "skyhand không cần từng ứng dụng hỗ trợ riêng. Nó nhìn màn hình và dùng chuột, bàn phím như người ngồi trước máy.",
    cards: [
      ["Nhìn", "Mỗi giây gửi tối đa một hình màn hình, thêm một hình ngay sau mỗi thao tác để xem kết quả."],
      ["Dùng chuột", "Di chuột, bấm, bấm đúp, kéo thả và cuộn ở chỗ nó nhìn thấy trên màn hình. Bạn chọn nó phải hỏi trước mỗi cú bấm hay không."],
      ["Dùng bàn phím", "Gõ cả câu tiếng Việt có dấu, nhấn phím và các tổ hợp phím."],
    ],
    typed: "Xin chào! Hôm nay",
    more: [
      ["Gõ chữ cũng được", "Tắt micro và nhắn cho skyhand như nhắn tin."],
      ["Ngắt lời lúc nào cũng được", "Nói chen vào là skyhand ngừng nói để nghe bạn."],
      ["Chỉ xem, không động vào", "Tắt công tắc điều khiển thì skyhand chỉ nhìn và trả lời."],
      ["Xem lại phiên cũ", "Đọc lại lời đã nói và thao tác đã làm. Muốn xoá thì tắt điều khiển trước."],
    ],
  },
  safety: {
    title: "Bạn chọn khi nào skyhand phải hỏi",
    text: "Với những thao tác trong danh sách “Hỏi trước” dưới đây, mã chương trình buộc skyhand phải hỏi, trừ khi bạn chọn mức Toàn quyền. Các thao tác khác thì không có khoá này.",
    alt: "Hộp hỏi duyệt của skyhand với dữ liệu mẫu: phím enter, câu cần nói “cho phép 7”, nút Từ chối và nút Cho phép.",
    points: [
      ["Đồng ý bằng giọng nói hoặc nút bấm", "Nói “cho phép” kèm mã số đang hiện, hoặc bấm nút. Gõ chữ thì không duyệt được. Sau 30 giây không trả lời, thao tác bị từ chối."],
      ["Thấy chỗ sắp bấm trước khi duyệt", "Hộp hỏi hiện hình cắt từ màn hình, đánh dấu đúng điểm sẽ bấm. Nếu phần hình đó đổi khác trước khi bấm, skyhand không bấm."],
      ["Ba mức quyền", "Hỏi tất cả: hỏi trước cả mỗi cú bấm. Cần thiết, mức mặc định: tự bấm chuột, vẫn hỏi trước Enter và phần lớn phím tắt. Toàn quyền: không hỏi gì và tự bật điều khiển. Mức được nhớ cho lần sau, và chỉ bạn nâng được, AI thì không."],
      ["Dừng ngay", "Bấm STOP, nhấn Esc trong cửa sổ skyhand, hoặc nói “dừng” khi micro đang bật. Trên COSMIC, nút STOP nằm ngay ở góc màn hình. Bạn cũng có thể gán một phím tắt của hệ thống, xem phần cài đặt."],
      ["Không tự làm mãi", "Sau 15 thao tác mà bạn không nói, không nhắn và không bấm nút Cho phép, skyhand phải chờ bạn. Ở mức Toàn quyền là 100 thao tác. Hãy đeo tai nghe: tiếng loa lọt vào micro có thể bị tính là lời bạn và đếm lại từ đầu."],
    ],
    asked: {
      title: "Hỏi trước",
      items: [
        "Chỉ ở mức Hỏi tất cả: mọi cú bấm chuột, kéo thả, phím Space, phím menu, và Alt một mình hay cộng phím chữ, số",
        "Phím Enter và Delete, và Backspace sau khi chọn tất cả bằng Ctrl+A",
        "Phím F1 đến F12, kể cả trong tổ hợp như Alt+F4",
        "Mọi tổ hợp có phím Super",
        "Tổ hợp có Ctrl, trừ vài tổ hợp quen thuộc như Ctrl+C và Ctrl+Z",
        "Bấm chuột giữa, và dán bằng Shift+Insert",
        "Gõ đoạn chữ có xuống dòng",
      ],
    },
    open: {
      title: "Không bị chặn, ví dụ như",
      items: [
        "Phím Backspace, trừ khi vừa chọn tất cả bằng Ctrl+A",
        "Ở mức Cần thiết: bấm chuột, kể cả lên nút “Gửi” hay “Xoá”, kéo thả, phím Space và Alt cộng phím chữ",
        "Ở mức Toàn quyền: tất cả, kể cả Enter, xoá, gửi và thanh toán",
        "Di chuột và cuộn",
        "Phím chữ, số và mũi tên khi nhấn một mình, và Alt+Tab",
        "Gõ chữ trên một dòng",
      ],
      note: "Danh sách này chưa đầy đủ. Ở mức Cần thiết, Gemini được dặn phải hỏi trước khi xoá, gửi hay thanh toán, nhưng đó là lời dặn, không phải khoá. Hãy ngồi trước máy khi bật điều khiển.",
    },
  },
  privacy: {
    title: "Màn hình và giọng nói của bạn được gửi tới Google",
    text: "Gemini Live chạy trên máy chủ của Google, nên skyhand không hoạt động ngoại tuyến. Với gói miễn phí, Google dùng dữ liệu đó để cải thiện sản phẩm.",
    out: {
      title: "Rời khỏi máy",
      items: ["Giọng nói khi micro bật", "Hình toàn màn hình, trong lúc có phiên", "Tin nhắn bạn gõ", "Trên COSMIC: tên và tiêu đề cửa sổ đang dùng, sau mỗi thao tác"],
      note: "Trước khi bắt đầu, hãy đóng trình quản lý mật khẩu, tệp bí mật và các cuộc trò chuyện riêng. Trong ứng dụng trên COSMIC, bấm “Bắt đầu” là skyhand xem màn hình ngay, không có hộp thoại hỏi lại, và ngừng khi phiên kết thúc.",
    },
    kept: {
      title: "Lưu trên máy bạn",
      items: ["Chữ của các phiên cũ, gồm cả chữ skyhand đã gõ giúp bạn", "Khoá API Gemini của bạn"],
      note: "skyhand không lưu tiếng và hình. Lịch sử không được mã hoá, và chương trình khác chạy dưới tài khoản của bạn vẫn đọc được. Chỉ xoá được lịch sử khi điều khiển đang tắt.",
    },
    alt: "Màn hình lịch sử của skyhand với dữ liệu mẫu: danh sách phiên cũ, lời nói, thao tác và nút xoá.",
  },
  install: {
    title: "Cài đặt",
    text: "Hiện skyhand chạy từ mã nguồn. Bản cài sẵn sẽ có cùng bản phát hành đầu tiên.",
    soon: "Sắp có",
    packages: [".deb", "AppImage"],
    follow: "Theo dõi bản phát hành trên GitHub",
    source: "Chạy từ mã nguồn",
    needs: "Cần Linux, git, make, uv, npm và Node.js 22.22.2+ hoặc 24.15+.",
    steps: [
      ["Tải về và cài", "Bước này không dùng sudo. Các lệnh cần sudo được in ra để bạn đọc rồi tự chạy."],
      ["Cấp quyền chuột và bàn phím", "Chạy các lệnh vừa in ra. Lưu ý: sau đó mọi chương trình trong phiên đăng nhập của bạn đều giả lập được chuột và bàn phím."],
      ["Thêm khoá API", "Tạo khoá ở Google AI Studio rồi điền vào tệp .env."],
      ["Kiểm tra và chạy", "Mở đúng đường link được in ra. Đừng gửi link đó cho ai."],
      ["Bắt đầu một phiên", "Bấm “Bắt đầu”, cho phép dùng micro, rồi chia sẻ toàn màn hình. Đừng chọn một cửa sổ hay một tab, vì skyhand sẽ bấm sai chỗ. Khi muốn nó thao tác, bật “Cho phép điều khiển”."],
      ["Gán phím dừng khẩn cấp", "Trong cài đặt phím tắt của COSMIC, thêm một phím tắt chạy lệnh này. Phím đó dừng được cả khi bạn đang ở cửa sổ khác."],
    ],
    key: "Tạo khoá ở Google AI Studio",
    command: "lệnh của bước",
    copy: "Chép",
    copied: "Đã chép",
  },
  limits: {
    title: "Những điều nên biết trước",
    text: "skyhand còn mới. Đây là những chỗ nó chưa làm tốt.",
    items: [
      ["Mới thử trên một hệ", "skyhand được làm cho Pop!_OS COSMIC (Wayland) với một màn hình; có nhiều màn hình thì không bật điều khiển được. Các hệ khác chưa được kiểm tra."],
      ["Giao diện tiếng Việt", "Gemini trả lời bằng ngôn ngữ bạn nói, nhưng giao diện và câu duyệt bằng giọng nói chỉ có tiếng Việt."],
      ["Có thể bấm nhầm", "AI đoán vị trí từ hình ảnh, nên có lúc nhắm sai chỗ hoặc hiểu sai ý bạn. Ở mức Hỏi tất cả, bạn thấy điểm được đánh dấu trước khi cho phép."],
      ["Khó bấm vào chỗ đang chuyển động", "Nếu phần hình bạn vừa duyệt thay đổi, như video đang chạy, skyhand không bấm và phải hỏi lại."],
      ["Có thể bị chữ trên màn hình lừa", "Một trang web hay email có thể chứa lời xúi AI làm việc bạn không yêu cầu. skyhand giảm được rủi ro này, không loại bỏ được."],
      ["Cần đeo tai nghe", "Micro có thể thu lại giọng của skyhand từ loa. Tiếng vọng đó làm hỏng việc duyệt bằng giọng nói và có thể đặt lại giới hạn số thao tác."],
      ["Ghi đè clipboard", "skyhand gõ chữ bằng cách dán, nên nội dung bạn vừa chép sẽ mất. Đoạn chữ nó gõ vẫn nằm trong clipboard, và trình quản lý clipboard có thể lưu lại."],
      ["Có lúc nói “dừng” không có tác dụng", "Đó là khi micro tắt hoặc khi đang kết nối lại. Hãy dùng STOP, Esc hoặc phím tắt dừng khẩn cấp."],
      ["Không nối tiếp phiên cũ", "Lịch sử chỉ để đọc. Phiên mới không nhớ phiên trước."],
    ],
  },
  footer: {
    line: "Mã nguồn mở theo giấy phép MIT.",
    apart: "Dự án độc lập, không thuộc Google. Gemini là nhãn hiệu của Google.",
    source: "Mã nguồn",
    issues: "Báo lỗi",
    limits: "Giới hạn",
  },
};

export type Copy = typeof vi;

const en: Copy = {
  title: "skyhand: control your Linux computer by voice",
  description:
    "An open-source Linux app: speak or type, and Gemini Live watches the screen and uses the mouse and keyboard for you.",
  skip: "Skip to main content",
  nav: {
    label: "On this page",
    items: [
      ["what", "Features"],
      ["safety", "Safety"],
      ["privacy", "Privacy"],
      ["install", "Install"],
    ],
    language: "Language",
  },
  hero: {
    title: ["Control your computer", "with your voice"],
    text: "Say or type what you need done. Gemini Live watches the screen, and skyhand moves the mouse, clicks and types for you.",
    install: "How to install",
    github: "View on GitHub",
    note: "Open source under the MIT license. For Linux.",
    heard: "Open the text editor and type hello for me.",
  },
  session: {
    title: "Every action shows up in front of you",
    text: "Each click and key it has sent is listed in the same window as your conversation. The amber border means skyhand is allowed to control the computer.",
    alt: "The skyhand window with sample data, in Vietnamese: a list of actions, the orb showing its state, the conversation and a red STOP button.",
  },
  states: {
    title: "One look at the orb tells you what it is doing",
    text: "The orb changes colour as things happen, so you know whose turn it is without reading. Pick a state to try it.",
    legend: "State",
    items: [
      ["listening", "Listening", "Your turn. The microphone is open."],
      ["speaking", "Speaking", "Answering. To interrupt, start talking."],
      ["acting", "Acting", "Using the mouse or the keyboard."],
      ["waiting", "Asking", "Needs your approval before going on."],
    ],
  },
  what: {
    title: "It uses the computer the way you do",
    text: "Apps need no special support. skyhand looks at the screen and works the mouse and keyboard, like a person sitting there.",
    cards: [
      ["Sees", "Sends at most one picture of the screen a second, plus one right after each action to check the result."],
      ["Uses the mouse", "Moves, clicks, double-clicks, drags and scrolls at places it sees on the screen. You choose whether it has to ask before each click."],
      ["Uses the keyboard", "Types whole sentences, accents included, and presses keys and shortcuts."],
    ],
    typed: "Hello! Today we",
    more: [
      ["Typing works too", "Turn the microphone off and message skyhand like a chat."],
      ["Interrupt at any time", "Talk over skyhand and it stops speaking to listen."],
      ["Look, don't touch", "With the control switch off, skyhand only watches and answers."],
      ["Reread past sessions", "See what was said and done. To delete any of it, turn control off first."],
    ],
  },
  safety: {
    title: "You choose when skyhand has to ask",
    text: "For the actions under “Asks first” below, the program's code makes skyhand ask, unless you choose the Full level. Other actions have no such lock.",
    alt: "skyhand's approval dialog with sample data, in Vietnamese: the enter key, a phrase to say that ends in the number 7, and buttons to refuse or allow.",
    points: [
      ["Approve by voice or button", "Say “<span lang='vi'>cho phép</span>” (“allow”) and the number on screen, or press the button. Typing does not approve. No answer within 30 seconds means no."],
      ["See the target before you approve", "The dialog shows that part of your screen with the exact point marked. If that part changes before the click, skyhand does not click."],
      ["Three permission levels", "Ask for everything: asks before each click too. When needed, the default: clicks by itself, still asks before Enter and most shortcuts. Full: asks for nothing and turns control on by itself. Your choice is remembered, and only you can raise it, not the AI."],
      ["Stop at once", "Press STOP, hit Esc in the skyhand window, or say “stop” while the microphone is on. On COSMIC, a STOP button sits in the corner of the screen. You can also bind a system shortcut; see the install steps."],
      ["No endless runs", "After 15 actions without you speaking, sending a message or pressing the approve button, skyhand has to wait for you. At the Full level it is 100 actions. Wear headphones: speaker sound reaching the microphone can count as you speaking and restart the count."],
    ],
    asked: {
      title: "Asks first",
      items: [
        "Only at the Ask for everything level: every click, every drag, the Space and menu keys, and Alt alone or with a letter or number",
        "The Enter and Delete keys, and Backspace after selecting everything with Ctrl+A",
        "The F1 to F12 keys, also in shortcuts such as Alt+F4",
        "Any shortcut with the Super key",
        "Shortcuts with Ctrl, except a few common ones such as Ctrl+C and Ctrl+Z",
        "Middle click, and pasting with Shift+Insert",
        "Typing text that contains a line break",
      ],
    },
    open: {
      title: "Not blocked, for example",
      items: [
        "The Backspace key, unless everything was just selected with Ctrl+A",
        "At the When needed level: clicks, even on a “Send” or “Delete” button, drags, the Space key and Alt with a letter",
        "At the Full level: everything, including Enter, deleting, sending and paying",
        "Moving the pointer and scrolling",
        "Letter, number and arrow keys pressed alone, and Alt+Tab",
        "Typing a single line of text",
      ],
      note: "This list is not complete. At the When needed level Gemini is told to ask before deleting, sending or paying, but that is an instruction, not a lock. Stay at the computer while control is on.",
    },
  },
  privacy: {
    title: "Your screen and voice are sent to Google",
    text: "Gemini Live runs on Google's servers, so skyhand does not work offline. On the free tier, Google uses that data to improve its products.",
    out: {
      title: "Leaves your computer",
      items: ["Your voice, while the microphone is on", "Pictures of the whole screen, during a session", "Messages you type", "On COSMIC: the name and title of the active window, after each action"],
      note: "Before you start, close your password manager, secret files and private conversations. In the app on COSMIC, skyhand sees the screen as soon as you press “<span lang='vi'>Bắt đầu</span>” (Start), with no dialog, and stops when the session ends.",
    },
    kept: {
      title: "Saved on your computer",
      items: ["The text of past sessions, including what skyhand typed for you", "Your Gemini API key"],
      note: "skyhand does not save sound or pictures. The history is not encrypted, and other programs running under your account can read it. You can delete it only while control is off.",
    },
    alt: "skyhand's history screen with sample data, in Vietnamese: a list of past sessions, what was said and done, and delete buttons.",
  },
  install: {
    title: "Install",
    text: "For now, skyhand runs from source. Ready-made packages will come with the first release.",
    soon: "Coming soon",
    packages: [".deb", "AppImage"],
    follow: "Watch for releases on GitHub",
    source: "Run from source",
    needs: "You need Linux, git, make, uv, npm and Node.js 22.22.2+ or 24.15+.",
    steps: [
      ["Download and set up", "This step never uses sudo. The commands that need it are printed for you to read and run."],
      ["Allow mouse and keyboard access", "Run the printed commands. Note: after that, every program in your login session can simulate the mouse and keyboard."],
      ["Add an API key", "Create a key in Google AI Studio and put it in the .env file."],
      ["Check and run", "Open the exact link that is printed. Do not share it with anyone."],
      ["Start a session", "Press “<span lang='vi'>Bắt đầu</span>” (Start), allow the microphone, then share your entire screen. Do not pick a window or a tab, or skyhand will click in the wrong places. When you want it to act, turn on “<span lang='vi'>Cho phép điều khiển</span>” (Allow control)."],
      ["Bind an emergency stop", "In COSMIC's keyboard shortcut settings, add a shortcut that runs this command. It works even while you are in another window."],
    ],
    key: "Create a key in Google AI Studio",
    command: "commands for step",
    copy: "Copy",
    copied: "Copied",
  },
  limits: {
    title: "Good to know first",
    text: "skyhand is young. This is where it falls short.",
    items: [
      ["Tried on one system only", "skyhand is made for Pop!_OS COSMIC (Wayland) with a single monitor; with more than one, control cannot be turned on. Other systems are untested."],
      ["Vietnamese interface", "Gemini answers in the language you speak, but the interface and the spoken approval phrase are in Vietnamese only."],
      ["It can aim at the wrong thing", "The AI judges positions from a picture, so it sometimes misses or misunderstands you. At the Ask for everything level you see the marked point before you allow a click."],
      ["Moving targets are hard to click", "If the part of the screen you approved changes, as in a playing video, skyhand does not click and has to ask again."],
      ["On-screen text can mislead it", "A web page or email may contain text that urges the AI to do things you never asked for. skyhand reduces this risk but cannot remove it."],
      ["You need headphones", "The microphone can pick up skyhand's own voice from the speakers. That echo interferes with voice approval and can reset the action limit."],
      ["It overwrites the clipboard", "skyhand types by pasting, so whatever you last copied is lost. The text it typed stays in the clipboard, where a clipboard manager may keep it."],
      ["Saying “stop” does not always work", "It has no effect while the microphone is off or while skyhand is reconnecting. Use STOP, Esc or the emergency stop shortcut."],
      ["Sessions don't carry over", "History is for reading only. A new session does not remember the last one."],
    ],
  },
  footer: {
    line: "Open source under the MIT license.",
    apart: "An independent project, not part of Google. Gemini is a trademark of Google.",
    source: "Source code",
    issues: "Report a problem",
    limits: "Limits",
  },
};

export const COPY: Record<Lang, Copy> = { vi, en };
