/**
 * Every word of the documentation, as HTML. The rules of copy.ts hold here too: claims must match
 * the code and README.md, and Vietnamese inside English text is marked with `lang`.
 */
import type { Lang } from "./copy.ts";
import { type Command, REPO } from "./release.ts";

export type Block =
  | string // a paragraph
  | { h: [id: string, title: string] }
  | { list: string[] }
  | { steps: string[] }
  | { code: Command; name: string } // the name tells the page's boxes apart
  | { note: string }
  | { table: { head: string[]; rows: string[][] } };

export interface Section {
  id: string;
  title: string;
  blocks: Block[];
}

export interface Docs {
  title: string;
  description: string;
  heading: string;
  text: string;
  contents: string;
  sections: Section[];
}

const file = (path: string, name = path) => `<a href="${REPO}/blob/main/${path}">${name}</a>`;
const RELEASES = `${REPO}/releases`;
const AI_STUDIO = `<a href="https://aistudio.google.com/apikey">Google AI Studio</a>`;

const en = (released: boolean): Docs => ({
  title: "skyhand documentation",
  description: "Install skyhand, add a Gemini API key, choose what it must ask about, stop it, and fix common problems.",
  heading: "Documentation",
  text: "How to install, use and stop skyhand, and what it does with your data.",
  contents: "Contents",
  sections: [
    {
      id: "start",
      title: "Getting started",
      blocks: [
        "skyhand controls your computer when you speak or type. Google's Gemini Live hears you and sees your screen; skyhand then moves the real mouse and presses real keys.",
        {
          steps: [
            `<a href="#install">Install skyhand</a> as a .deb or an AppImage, or run it from source.`,
            `<a href="#key">Add a Gemini API key</a> in <strong>Settings</strong>.`,
            `<a href="#levels">Choose the permission level</a> with the button at the top right. To begin carefully, take <strong>Ask for everything</strong>.`,
            `<a href="#stop">Set up the emergency stop shortcut</a>.`,
            "Close what Google must not see, press <strong>Start</strong>, and say what you want done. While <strong>Allow control</strong> is off, skyhand only watches and answers. Turn it on when you want it to act.",
          ],
        },
        { note: "Stay at the computer while control is on. The AI can misunderstand you, aim at the wrong place, or be misled by text on the screen." },
        { h: ["requirements", "Requirements"] },
        {
          list: [
            "An x86-64 computer with Linux and a Wayland session. skyhand is made for Pop!_OS COSMIC and has been tried only on Pop!_OS 24.04. Do not use it in an X11 session: there the app may share your screen without asking.",
            "One monitor. With more than one, control cannot be turned on; watching and answering still work.",
            "An internet connection and a Gemini API key.",
            "A microphone and headphones are useful but not required: you can type everything.",
          ],
        },
      ],
    },
    {
      id: "install",
      title: "Install",
      blocks: [
        released
          ? `Download the .deb or the AppImage, and <code>SHA256SUMS</code>, from the <a href="${RELEASES}">Releases page</a> into one folder. This command must print the file's name and <code>OK</code>:`
          : `There is no release yet, so the <a href="${RELEASES}">Releases page</a> is empty. Until the first one is out, build the packages yourself. You need git, make, binutils and the tools listed under <a href="#source">From source</a>. Quit skyhand first if it is running, as the check at the end uses its port. The .deb and the AppImage are then in <code>dist/packages</code>:`,
        released ? { code: "verify", name: "Verify" } : { code: "build", name: "Build" },
        "The packages are not signed. The computer that installs them needs neither Python nor Node.js.",
        { h: ["deb", ".deb package (recommended)"] },
        { code: "deb", name: ".deb" },
        "Then open skyhand from the app launcher. The package also installs <code>wl-clipboard</code>, which skyhand types with, and a udev rule that gives access to <code>/dev/uinput</code>, the virtual mouse and keyboard.",
        { note: "With that rule, every program in your login session can simulate a mouse and keyboard, not just skyhand." },
        { h: ["appimage", "AppImage"] },
        { code: "appImage", name: "AppImage" },
        "The AppImage installs nothing. If <code>wl-clipboard</code> or access to <code>/dev/uinput</code> is missing, it shows the commands to run. It refuses to start where Chromium's sandbox cannot work, as on Ubuntu 24.04 by default: use the .deb there.",
        { h: ["source", "From source"] },
        `You need git, make, <a href="https://docs.astral.sh/uv/">uv</a>, which fetches Python by itself, and <a href="https://nodejs.org/">Node.js</a> 22.22.2+, 24.15+ or 26+ with npm. The Node.js that Ubuntu 24.04 packages is older.`,
        { code: "source", name: "Set up" },
        "This never uses sudo. It prints the commands that do, for you to read and run:",
        { code: "access", name: "Access to the mouse and keyboard" },
        "Then check the computer and start skyhand. Open the exact link that it prints in a browser. The link holds an access code, so do not send it to anyone.",
        { code: "run", name: "Check and run" },
        { h: ["doctor", "Check the computer"] },
        "The check prints one line for each point, <code>ok</code> or <code>FAIL</code> with what to do. It never prints the API key. With the .deb:",
        { code: "doctorDeb", name: "Check, .deb" },
        "With the AppImage:",
        { code: "doctorAppImage", name: "Check, AppImage" },
        "From source, where its <code>port</code> line also fails while skyhand is running:",
        { code: "doctorSource", name: "Check, source" },
        { h: ["update", "Update"] },
        "skyhand does not look for new versions. First choose <strong>Quit</strong> in the tray menu. Then install the new .deb over the old one, or replace the AppImage. Your key, settings and history stay. From source:",
        { code: "updateSource", name: "Update from source" },
        { h: ["uninstall", "Uninstall"] },
        "Remove the .deb with this command, then restart the computer. A program that already has access to the virtual mouse and keyboard keeps it until it ends.",
        { code: "removeDeb", name: "Uninstall the .deb" },
        "For the AppImage or the source, delete the file or the folder. If you added the udev rule by hand, remove it too and restart:",
        { code: "removeRule", name: "Remove the udev rule" },
        "Two folders stay in your home folder: <code>~/.config/skyhand</code> with the key and the settings, and <code>~/.local/share/skyhand</code> with the history. Delete them if you want.",
      ],
    },
    {
      id: "key",
      title: "API key",
      blocks: [
        "skyhand uses Gemini with a key of your own.",
        {
          steps: [
            `Create a key in ${AI_STUDIO}.`,
            "Open <strong>Settings</strong>, the gear at the top right. In the app, <strong>Change the API key…</strong> in the tray menu leads there too.",
            "Paste the key and press <strong>Save key</strong>. The next session uses it.",
          ],
        },
        "The key is saved in <code>~/.config/skyhand/.env</code>, which only your user account can read. The page learns whether there is a key, but never gets it back.",
        "The key cannot be changed during a session or for 2 seconds after one, so that the AI cannot change it. This does not stop a command that edits the file directly.",
        { h: ["model", "From source"] },
        "You can also copy <code>.env.example</code> to <code>.env</code> in the source folder and fill in <code>GEMINI_API_KEY</code>. A key saved in Settings wins over that file and over the environment. The model is <code>gemini-4-live</code> unless the variable <code>GEMINI_MODEL</code> names another.",
      ],
    },
    {
      id: "levels",
      title: "Permission levels",
      blocks: [
        "The level decides which actions wait for your approval. The button at the top right shows it and changes it, and it is remembered for the next sessions.",
        {
          table: {
            head: ["Level", "Asks before", "Control"],
            rows: [
              ["Ask for everything", "every click and drag, and everything below", "you turn it on"],
              ["When needed (default)", "Enter, Delete, most shortcuts, middle clicks and text of several lines; other clicks run at once", "you turn it on"],
              ["Full", "nothing", "turns on by itself when a session starts"],
            ],
          },
        },
        { note: "At the Full level skyhand presses Enter, deletes, sends and pays without asking, even when it has misunderstood you. If you turn control off there, it stays off for the rest of that session." },
        "You can lower the level at any time. Only you can raise it: control must be off, and 2 seconds must have passed since the last action. The sheet where you choose therefore pauses control while it is open.",
        "The level is kept in <code>~/.config/skyhand/settings.json</code> with a signature. If the file was edited or is damaged, skyhand asks for everything.",
        { h: ["asked", "What is asked for"] },
        "The program's code decides this, not the AI. At <strong>When needed</strong> and <strong>Ask for everything</strong>:",
        {
          list: [
            "Enter, Delete, and pasting with Shift+Insert;",
            "F1 to F12, alone or in a shortcut;",
            "Backspace after skyhand has selected everything with Ctrl+A;",
            "every shortcut with Super;",
            "shortcuts with Ctrl, except Ctrl with one of A, C, F, L, T, Y, Z or Tab, and Ctrl+Shift+Tab;",
            "middle clicks, and typing text that contains a line break or another control character except tab.",
          ],
        },
        "At <strong>Ask for everything</strong> also every other click, every drag, the Space and menu keys, and Alt alone, with Shift, or with a letter, digit or sign.",
        "Some keys are blocked at every level: SysRq, the power and sleep keys, Alt+PrintScreen, and Ctrl+Alt with Delete, Backspace or F1 to F12.",
        "Everything else runs without a question, such as letters and arrows pressed alone, Alt+Tab, scrolling and typing a single line.",
      ],
    },
    {
      id: "talk",
      title: "Voice and typing",
      blocks: [
        "Press <strong>Start</strong> and speak in plain words. To interrupt an answer, just talk. Wear headphones: the microphone can pick up skyhand's own voice from the speakers.",
        "In the app on COSMIC, pressing Start is all it takes. On other desktops, and in a browser, you also choose what to share: always the entire screen, never a window or a tab, or clicks land in the wrong place.",
        { h: ["typing", "Type instead"] },
        "During a session, write in the message box and press Enter; Shift+Enter starts a new line. A message can have 2,000 characters. <strong>Type only</strong> starts a session without the microphone.",
        {
          list: [
            "A typed message never approves an action. If a request is open, a message that is accepted denies it.",
            "The message box is locked while skyhand acts and for 2 seconds after, so that text the AI types there by mistake is not sent as your words. The microphone and speaker buttons are locked for the same time.",
          ],
        },
        { h: ["language", "Language"] },
        "The interface is in English or Vietnamese. Choose in <strong>Settings</strong> while there is no session. If you speak another language, skyhand answers in that one, but approval by voice needs the words of the chosen language.",
        { h: ["clipboard", "Your clipboard"] },
        "skyhand types text by pasting it. What you last copied is overwritten, and the typed text stays in the clipboard.",
      ],
    },
    {
      id: "approve",
      title: "Approval and STOP",
      blocks: [
        "When an action has to be approved, skyhand shows exactly what it will do, with a number. For a click you see that part of your screen with the point marked. No answer within 30 seconds means no.",
        { h: ["voice", "Approve by voice"] },
        "Say “allow 7” or “approve 7”, with the number that is shown, and then stay silent for about 1.5 seconds. Say “no” to deny.",
        {
          list: [
            "Say nothing else: “please allow 7” or a question approves nothing.",
            "Wait until skyhand has finished speaking, or it asks you to repeat.",
            "After 2 wrong numbers only the button approves, until you restart skyhand.",
          ],
        },
        { h: ["button", "Approve with the button"] },
        "Press <strong>Allow</strong> or <strong>Deny</strong>. After Allow you have 3 seconds to click back into the window that the keys are meant for, or to bring the target of a click to the front if it is covered. Stay silent meanwhile.",
        "If the part of the screen that you saw changes before the click, skyhand does not click. That is why it has trouble with playing videos. On COSMIC, approved keys are sent only if the window that was active when skyhand asked is active again.",
        { h: ["stop", "Stop it"] },
        "Any of these turns control off at once, and only you can turn it on again:",
        {
          list: [
            "the <strong>STOP</strong> button in the window and, on COSMIC, at the bottom right of the screen;",
            "the <code>Esc</code> key, while skyhand's window has the focus;",
            "saying or typing “stop” or “<span lang='vi'>dừng</span>”;",
            "<strong>Stop control</strong> in the tray menu;",
            "a shortcut of your own, which works from every window.",
          ],
        },
        "For the shortcut, open COSMIC's keyboard settings and add a custom one that runs this, with the .deb:",
        { code: "stopDeb", name: "Stop, .deb" },
        "With the AppImage or from source, use this instead. It needs <code>curl</code>:",
        { code: "stopOther", name: "Stop, AppImage and source" },
        "Try it once while control is on: the <strong>Allow control</strong> switch must turn off.",
        { note: "Saying “stop” does nothing while the microphone is off or while the window says “Reconnecting”. Use STOP, Esc or the shortcut then." },
        { h: ["limit", "The action limit"] },
        "After 15 actions without you speaking, sending a message or pressing Allow, skyhand waits for you. At the Full level the limit is 100.",
      ],
    },
    {
      id: "sessions",
      title: "Sessions and history",
      blocks: [
        "A session runs from <strong>Start</strong> to <strong>End</strong>. Closing the app's window ends it too and turns control off, but the app stays in the tray; choose <strong>Quit</strong> there to end the app.",
        "On COSMIC, skyhand's window minimises itself before it acts and comes back when it needs your approval. If you open it yourself while control is on, actions wait until you go to another window, speak, send a message or turn control on again.",
        { h: ["history", "History"] },
        "skyhand saves the text of each session on your computer: what you said and typed, the answers, the actions, your approvals, and what turned control on or off. Sound and pictures are not saved.",
        "Open it with the <strong>History</strong> button, which lists the 100 newest sessions. You can delete one or all of them while control is off. The history is for reading only: a new session does not remember the last one.",
        { note: "Text that skyhand typed into other apps is in the history too, and the file is not encrypted: <code>~/.local/share/skyhand/history.db</code>." },
      ],
    },
    {
      id: "privacy",
      title: "Privacy",
      blocks: [
        "Gemini Live runs on Google's servers, so skyhand cannot work offline. On the free tier, Google uses what it receives to improve its products.",
        { h: ["sent", "What is sent to Gemini"] },
        {
          list: [
            "your voice, while the microphone is on during a session;",
            "pictures of the whole screen during a session, at most one a second and one more right after each action;",
            "the messages you type;",
            "on COSMIC, the name and title of the active window after each action.",
          ],
        },
        "Before you start, close your password manager, secret files and private conversations.",
        { h: ["watching", "When the screen is watched"] },
        "In the app on COSMIC, skyhand watches from Start until the session ends. There is no dialog; the window says “Watching the screen”. On other desktops the screen may stay shared between sessions, but no picture is sent while there is no session. <strong>Stop sharing</strong> ends that.",
        { h: ["kept", "What stays on your computer"] },
        "The API key, the settings and the history. Other programs that run under your account can read them. The page is served only on this computer, and a session can be opened only with the access code, which changes each time skyhand starts.",
      ],
    },
    {
      id: "trouble",
      title: "Troubleshooting",
      blocks: [
        `Start with the <a href="#doctor">check</a>. It names most of these.`,
        {
          table: {
            head: ["What you see", "What to do"],
            rows: [
              ["“skyhand needs one more step”", "Run the commands that it shows, then press <strong>Try again</strong>. They are also printed in the terminal."],
              ["No access to <code>/dev/uinput</code>, though the rule is installed", "Restart the computer."],
              ["“Port 8765 is in use”", "Another skyhand is running. If it is the background service, stop it with <code>systemctl --user stop skyhand</code>."],
              ["The AppImage says that it cannot use Chromium's sandbox", "Install the .deb."],
              ["The API key is missing, or Gemini refused it", "End the session, wait a few seconds and paste a key in <strong>Settings</strong>."],
              ["The free Gemini quota is used up", "Wait, and try again later."],
              ["Control stays off because of a second screen", "Leave only one screen on."],
              ["skyhand types no keys", "It cannot tell which window is focused. Make sure that this is a Wayland session."],
              ["It does not click where a video is playing", "Pause the video, or click yourself."],
              ["It hears its own voice", "Wear headphones."],
              ["<code>make setup</code> says that Node.js does not fit", "Install Node.js 22.22.2+, 24.15+ or 26+."],
              ["<code>make package</code> fails because <code>/dev/uinput</code> is missing or not writable", "The packages are built and only the check failed. Add <code>CHECK_FLAGS=--without-input</code>."],
            ],
          },
        },
        `Still stuck? <a href="${REPO}/issues">Open an issue</a> with the output of the check. Never post your API key or the link that skyhand prints.`,
      ],
    },
    {
      id: "faq",
      title: "FAQ",
      blocks: [
        { h: ["faq-cost", "Does it cost anything?"] },
        "skyhand is open source under the MIT license. Gemini runs on your own API key, so Google's limits and prices for that key apply.",
        { h: ["faq-systems", "Does it work on other desktops, or on Windows and macOS?"] },
        "It is made for Linux with Wayland and has been tried only on Pop!_OS COSMIC. Window handling and the STOP button on the screen need COSMIC. There is no version for Windows or macOS.",
        { h: ["faq-local", "Can it use another AI, or one on my computer?"] },
        "No. It works only with Gemini Live.",
        { h: ["faq-wrong", "Can it do something I did not ask for?"] },
        "Yes. The AI can misunderstand you, miss its target, or follow text on a web page. Approval and STOP reduce the risk but do not remove it. Check important things yourself, also when it says that they are done.",
        { h: ["faq-google", "Is skyhand made by Google?"] },
        "No. It is an independent project. Gemini is a trademark of Google.",
      ],
    },
    {
      id: "develop",
      title: "Developing",
      blocks: [
        `Set up the project as under <a href="#source">From source</a>. These checks must pass before a change is done:`,
        { code: "check", name: "Tests" },
        "The tests need no API key and never touch the real mouse, keyboard or screen. To run the desktop app from source, which does act on your desktop:",
        { code: "app", name: "Desktop app" },
        {
          table: {
            head: ["Folder", "What it is"],
            rows: [
              ["<code>src/skyhand/</code>", "the server, in Python: the Gemini session, approvals, input, capture"],
              ["<code>web/</code>", "the page, in React"],
              ["<code>desktop/</code>", "the Electron app around both"],
              ["<code>site/</code>", "this site"],
              ["<code>packaging/</code>", "the packages and their check"],
            ],
          },
        },
        `Read ${file("CONTRIBUTING.md")} before a pull request and ${file("AGENTS.md")} for the safety rules that the code must keep. Report security problems as ${file("SECURITY.md")} says. ${file("CHANGELOG.md")} lists what has changed.`,
      ],
    },
  ],
});

const vi = (released: boolean): Docs => ({
  title: "Tài liệu skyhand",
  description: "Cài skyhand, thêm khoá API Gemini, chọn những gì nó phải hỏi, dừng nó, và xử lý các lỗi thường gặp.",
  heading: "Tài liệu",
  text: "Cách cài, dùng và dừng skyhand, và skyhand làm gì với dữ liệu của bạn.",
  contents: "Mục lục",
  sections: [
    {
      id: "start",
      title: "Bắt đầu",
      blocks: [
        "skyhand điều khiển máy tính khi bạn nói hoặc gõ. Gemini Live của Google nghe bạn và nhìn màn hình; skyhand thì di chuột thật và nhấn phím thật.",
        {
          steps: [
            `<a href="#install">Cài skyhand</a> bằng gói .deb hoặc AppImage, hoặc chạy từ mã nguồn.`,
            `<a href="#key">Thêm khoá API Gemini</a> trong <strong>Cài đặt</strong>.`,
            `<a href="#levels">Chọn mức quyền</a> bằng nút ở góc trên bên phải. Muốn bắt đầu cẩn thận thì chọn <strong>Hỏi tất cả</strong>.`,
            `<a href="#stop">Gán phím tắt dừng khẩn cấp</a>.`,
            "Đóng những gì Google không nên thấy, bấm <strong>Bắt đầu</strong> rồi nói việc cần làm. Khi <strong>Cho phép điều khiển</strong> đang tắt, skyhand chỉ xem và trả lời. Bật lên khi bạn muốn nó thao tác.",
          ],
        },
        { note: "Hãy ngồi trước máy khi bật điều khiển. AI có thể hiểu sai ý bạn, nhắm sai chỗ, hoặc bị chữ trên màn hình lừa." },
        { h: ["requirements", "Yêu cầu"] },
        {
          list: [
            "Máy x86-64 chạy Linux với phiên Wayland. skyhand được làm cho Pop!_OS COSMIC và mới thử trên Pop!_OS 24.04. Đừng dùng trong phiên X11: ở đó ứng dụng có thể chia sẻ màn hình mà không hỏi bạn.",
            "Một màn hình. Có nhiều màn hình thì không bật điều khiển được; xem và trả lời vẫn dùng được.",
            "Kết nối mạng và một khoá API Gemini.",
            "Micro và tai nghe thì nên có nhưng không bắt buộc: việc gì bạn cũng gõ được.",
          ],
        },
      ],
    },
    {
      id: "install",
      title: "Cài đặt",
      blocks: [
        released
          ? `Tải gói .deb hoặc AppImage, cùng <code>SHA256SUMS</code>, từ <a href="${RELEASES}">trang Releases</a> vào một thư mục. Lệnh này phải in ra tên tệp kèm <code>OK</code>:`
          : `Chưa có bản phát hành, nên <a href="${RELEASES}">trang Releases</a> còn trống. Trong lúc chờ bản đầu tiên, hãy tự dựng gói. Cần git, make, binutils và các công cụ ở mục <a href="#source">Từ mã nguồn</a>. Nếu skyhand đang chạy thì thoát trước, vì bước kiểm tra cuối dùng cổng của nó. Sau đó .deb và AppImage nằm trong <code>dist/packages</code>:`,
        released ? { code: "verify", name: "Kiểm tra tệp" } : { code: "build", name: "Dựng gói" },
        "Các gói không có chữ ký số. Máy cài gói không cần Python hay Node.js.",
        { h: ["deb", "Gói .deb (nên dùng)"] },
        { code: "deb", name: ".deb" },
        "Sau đó mở skyhand từ trình mở ứng dụng. Gói cài thêm <code>wl-clipboard</code>, thứ skyhand dùng để gõ chữ, và một luật udev cho quyền dùng <code>/dev/uinput</code>, tức chuột và bàn phím ảo.",
        { note: "Có luật đó rồi thì mọi chương trình trong phiên đăng nhập của bạn đều giả lập được chuột và bàn phím, không riêng skyhand." },
        { h: ["appimage", "AppImage"] },
        { code: "appImage", name: "AppImage" },
        "AppImage không cài gì. Nếu thiếu <code>wl-clipboard</code> hoặc quyền dùng <code>/dev/uinput</code>, nó hiện các lệnh cần chạy. Nó không chịu chạy ở nơi sandbox của Chromium không hoạt động được, như Ubuntu 24.04 mặc định: ở đó hãy dùng .deb.",
        { h: ["source", "Từ mã nguồn"] },
        `Cần git, make, <a href="https://docs.astral.sh/uv/">uv</a>, thứ tự tải Python, và <a href="https://nodejs.org/">Node.js</a> 22.22.2+, 24.15+ hoặc 26+ kèm npm. Bản Node.js trong kho gói của Ubuntu 24.04 cũ hơn.`,
        { code: "source", name: "Chuẩn bị" },
        "Bước này không dùng sudo. Nó in ra các lệnh cần sudo để bạn đọc rồi tự chạy:",
        { code: "access", name: "Quyền dùng chuột và bàn phím" },
        "Rồi kiểm tra máy và khởi động skyhand. Mở đúng link nó in ra bằng trình duyệt. Link có mã truy cập, nên đừng gửi cho ai.",
        { code: "run", name: "Kiểm tra và chạy" },
        { h: ["doctor", "Kiểm tra máy"] },
        "Mỗi mục kiểm tra in một dòng, <code>ok</code> hoặc <code>FAIL</code> kèm việc cần làm. Lệnh không bao giờ in khoá API. Với gói .deb:",
        { code: "doctorDeb", name: "Kiểm tra, .deb" },
        "Với AppImage:",
        { code: "doctorAppImage", name: "Kiểm tra, AppImage" },
        "Từ mã nguồn, khi đó dòng <code>port</code> còn báo lỗi nếu skyhand đang chạy:",
        { code: "doctorSource", name: "Kiểm tra, mã nguồn" },
        { h: ["update", "Cập nhật"] },
        "skyhand không tự tìm bản mới. Trước tiên chọn <strong>Thoát</strong> ở biểu tượng trên khay. Rồi cài gói .deb mới đè lên bản cũ, hoặc thay tệp AppImage. Khoá, cài đặt và lịch sử vẫn còn. Từ mã nguồn:",
        { code: "updateSource", name: "Cập nhật từ mã nguồn" },
        { h: ["uninstall", "Gỡ cài đặt"] },
        "Gỡ gói .deb bằng lệnh này rồi khởi động lại máy. Chương trình nào đã có quyền dùng chuột và bàn phím ảo thì vẫn giữ quyền tới khi tắt.",
        { code: "removeDeb", name: "Gỡ gói .deb" },
        "Với AppImage hoặc mã nguồn, xoá tệp hoặc thư mục đó. Nếu bạn đã tự thêm luật udev thì xoá luôn rồi khởi động lại máy:",
        { code: "removeRule", name: "Xoá luật udev" },
        "Hai thư mục còn lại trong thư mục cá nhân: <code>~/.config/skyhand</code> chứa khoá và cài đặt, <code>~/.local/share/skyhand</code> chứa lịch sử. Xoá chúng nếu muốn.",
      ],
    },
    {
      id: "key",
      title: "Khoá API",
      blocks: [
        "skyhand dùng Gemini bằng khoá của riêng bạn.",
        {
          steps: [
            `Tạo khoá ở ${AI_STUDIO}.`,
            "Mở <strong>Cài đặt</strong>, nút bánh răng ở góc trên bên phải. Trong ứng dụng, mục <strong>Đổi khoá API…</strong> ở biểu tượng trên khay cũng dẫn tới đó.",
            "Dán khoá rồi bấm <strong>Lưu khoá</strong>. Phiên sau sẽ dùng khoá này.",
          ],
        },
        "Khoá được lưu trong <code>~/.config/skyhand/.env</code>, chỉ tài khoản của bạn đọc được. Trang chỉ biết là có khoá hay chưa, không bao giờ nhận lại khoá.",
        "Không đổi khoá được khi đang có phiên và trong 2 giây sau đó, để AI không tự đổi. Điều này không chặn được lệnh sửa thẳng tệp đó.",
        { h: ["model", "Khi chạy từ mã nguồn"] },
        "Bạn cũng có thể chép <code>.env.example</code> thành <code>.env</code> trong thư mục mã nguồn rồi điền <code>GEMINI_API_KEY</code>. Khoá lưu trong Cài đặt được ưu tiên hơn tệp đó và hơn biến môi trường. Model là <code>gemini-4-live</code>, trừ khi biến <code>GEMINI_MODEL</code> ghi tên khác.",
      ],
    },
    {
      id: "levels",
      title: "Mức quyền",
      blocks: [
        "Mức quyền quyết định thao tác nào phải chờ bạn duyệt. Nút ở góc trên bên phải cho biết mức đang dùng và để đổi mức. Mức được nhớ cho các phiên sau.",
        {
          table: {
            head: ["Mức", "Hỏi trước", "Điều khiển"],
            rows: [
              ["Hỏi tất cả", "mọi cú bấm chuột, kéo thả, và tất cả những gì ở dòng dưới", "bạn tự bật"],
              ["Cần thiết (mặc định)", "Enter, Delete, phần lớn phím tắt, bấm chuột giữa và đoạn chữ nhiều dòng; các cú bấm khác chạy luôn", "bạn tự bật"],
              ["Toàn quyền", "không hỏi gì", "tự bật khi bắt đầu phiên"],
            ],
          },
        },
        { note: "Ở mức Toàn quyền, skyhand nhấn Enter, xoá, gửi và thanh toán mà không hỏi, kể cả khi nó hiểu sai ý bạn. Nếu bạn tắt điều khiển ở mức này thì nó tắt tới hết phiên đó." },
        "Hạ mức thì lúc nào cũng được. Chỉ bạn mới nâng được mức: điều khiển phải đang tắt và đã qua 2 giây từ thao tác cuối. Vì vậy bảng chọn mức tạm dừng điều khiển trong lúc mở.",
        "Mức nằm trong <code>~/.config/skyhand/settings.json</code> kèm chữ ký. Nếu tệp bị sửa hoặc hỏng, skyhand hỏi tất cả.",
        { h: ["asked", "Những gì phải hỏi"] },
        "Mã chương trình quyết định việc này, không phải AI. Ở mức <strong>Cần thiết</strong> và <strong>Hỏi tất cả</strong>:",
        {
          list: [
            "Enter, Delete, và dán bằng Shift+Insert;",
            "F1 đến F12, một mình hay trong tổ hợp;",
            "Backspace sau khi skyhand đã chọn tất cả bằng Ctrl+A;",
            "mọi tổ hợp có Super;",
            "tổ hợp có Ctrl, trừ Ctrl cộng một trong các phím A, C, F, L, T, Y, Z, Tab, và Ctrl+Shift+Tab;",
            "bấm chuột giữa, và gõ đoạn chữ có xuống dòng hay ký tự điều khiển khác, trừ tab.",
          ],
        },
        "Ở mức <strong>Hỏi tất cả</strong> còn có mọi cú bấm khác, mọi lần kéo thả, phím Space và phím menu, và Alt một mình, cùng Shift, hoặc cộng phím chữ, số hay dấu.",
        "Một số phím bị chặn ở mọi mức: SysRq, các phím nguồn và ngủ, Alt+PrintScreen, và Ctrl+Alt cộng Delete, Backspace hoặc F1 đến F12.",
        "Mọi thứ khác chạy mà không hỏi, như phím chữ và mũi tên nhấn một mình, Alt+Tab, cuộn và gõ chữ trên một dòng.",
      ],
    },
    {
      id: "talk",
      title: "Nói và gõ",
      blocks: [
        "Bấm <strong>Bắt đầu</strong> rồi nói bằng lời thường. Muốn ngắt câu trả lời thì cứ nói. Hãy đeo tai nghe: micro có thể thu lại giọng của skyhand từ loa.",
        "Trong ứng dụng trên COSMIC, chỉ cần bấm Bắt đầu. Trên hệ khác, và trong trình duyệt, bạn còn phải chọn thứ để chia sẻ: luôn là toàn màn hình, đừng chọn một cửa sổ hay một tab, nếu không skyhand sẽ bấm sai chỗ.",
        { h: ["typing", "Gõ thay vì nói"] },
        "Trong phiên, gõ vào ô tin nhắn rồi nhấn Enter; Shift+Enter để xuống dòng. Một tin dài tối đa 2.000 ký tự. <strong>Chỉ gõ chữ</strong> bắt đầu phiên không dùng micro.",
        {
          list: [
            "Tin đã gõ không bao giờ duyệt được thao tác. Khi đang có yêu cầu duyệt, tin được nhận sẽ từ chối yêu cầu đó.",
            "Ô tin nhắn bị khoá trong lúc skyhand thao tác và 2 giây sau đó, để chữ AI gõ nhầm vào đó không bị gửi như lời bạn. Nút micro và nút loa cũng bị khoá trong lúc ấy.",
          ],
        },
        { h: ["language", "Ngôn ngữ"] },
        "Giao diện có tiếng Anh và tiếng Việt. Chọn trong <strong>Cài đặt</strong> khi không có phiên. Nếu bạn nói tiếng khác, skyhand trả lời bằng tiếng đó, nhưng duyệt bằng giọng nói thì phải dùng câu của ngôn ngữ đang chọn.",
        { h: ["clipboard", "Clipboard của bạn"] },
        "skyhand gõ chữ bằng cách dán. Nội dung bạn vừa chép bị ghi đè, và đoạn chữ đã gõ vẫn nằm trong clipboard.",
      ],
    },
    {
      id: "approve",
      title: "Duyệt và dừng",
      blocks: [
        "Khi một thao tác phải được duyệt, skyhand hiện đúng việc sắp làm kèm một mã số. Với cú bấm chuột, bạn thấy phần màn hình đó với điểm sắp bấm được đánh dấu. Sau 30 giây không trả lời là từ chối.",
        { h: ["voice", "Duyệt bằng giọng nói"] },
        "Nói “cho phép 7” hoặc “đồng ý 7”, thay 7 bằng mã đang hiện, rồi im lặng khoảng 1,5 giây. Nói “không” hoặc “từ chối” để từ chối.",
        {
          list: [
            "Đừng nói thêm gì khác: “hãy cho phép 7” hay một câu hỏi thì không duyệt được gì.",
            "Đợi skyhand nói xong, nếu không nó sẽ nhắc bạn nói lại.",
            "Sau 2 lần đọc sai mã thì chỉ còn duyệt được bằng nút, cho tới khi khởi động lại skyhand.",
          ],
        },
        { h: ["button", "Duyệt bằng nút"] },
        "Bấm <strong>Cho phép</strong> hoặc <strong>Từ chối</strong>. Sau khi bấm Cho phép, bạn có 3 giây để bấm lại vào cửa sổ sẽ nhận phím, hoặc đưa chỗ sắp bấm ra trước nếu nó bị che. Trong lúc đó hãy giữ im lặng.",
        "Nếu phần màn hình bạn đã xem thay đổi trước khi bấm, skyhand không bấm. Vì vậy nó khó làm việc với video đang chạy. Trên COSMIC, phím đã duyệt chỉ được gửi nếu cửa sổ đang chọn lúc hỏi lại được chọn.",
        { h: ["stop", "Dừng"] },
        "Mỗi cách sau đều tắt điều khiển ngay, và chỉ bạn mới bật lại được:",
        {
          list: [
            "nút <strong>STOP</strong> trong cửa sổ và, trên COSMIC, nút <strong>DỪNG</strong> ở góc dưới bên phải màn hình;",
            "phím <code>Esc</code>, khi cửa sổ skyhand đang được chọn;",
            "nói hoặc gõ “dừng” hay “stop”;",
            "<strong>Dừng điều khiển</strong> ở biểu tượng trên khay;",
            "một phím tắt của riêng bạn, dùng được từ mọi cửa sổ.",
          ],
        },
        "Để gán phím tắt, mở cài đặt bàn phím của COSMIC và thêm một phím tắt tuỳ chỉnh chạy lệnh này, nếu cài bằng .deb:",
        { code: "stopDeb", name: "Dừng, .deb" },
        "Với AppImage hoặc mã nguồn, dùng lệnh này. Lệnh cần <code>curl</code>:",
        { code: "stopOther", name: "Dừng, AppImage và mã nguồn" },
        "Hãy bấm thử một lần khi điều khiển đang bật: công tắc <strong>Cho phép điều khiển</strong> phải tắt.",
        { note: "Nói “dừng” không có tác dụng khi micro tắt hoặc khi cửa sổ báo “Đang kết nối lại”. Lúc đó hãy dùng STOP, Esc hoặc phím tắt." },
        { h: ["limit", "Giới hạn số thao tác"] },
        "Sau 15 thao tác mà bạn không nói, không nhắn và không bấm Cho phép, skyhand chờ bạn. Ở mức Toàn quyền, giới hạn là 100.",
      ],
    },
    {
      id: "sessions",
      title: "Phiên và lịch sử",
      blocks: [
        "Một phiên kéo dài từ lúc bấm <strong>Bắt đầu</strong> tới lúc bấm <strong>Kết thúc</strong>. Đóng cửa sổ ứng dụng cũng kết thúc phiên và tắt điều khiển, nhưng ứng dụng còn ở khay; chọn <strong>Thoát</strong> ở đó để tắt hẳn.",
        "Trên COSMIC, cửa sổ skyhand tự thu nhỏ trước khi thao tác và hiện lại khi cần bạn duyệt. Nếu bạn tự mở nó trong lúc bật điều khiển, thao tác chờ tới khi bạn sang cửa sổ khác, nói, nhắn tin hoặc bật lại điều khiển.",
        { h: ["history", "Lịch sử"] },
        "skyhand lưu chữ của mỗi phiên trên máy bạn: lời bạn nói và gõ, câu trả lời, thao tác, kết quả duyệt, và điều khiển được bật hay tắt bởi cái gì. Tiếng và hình không được lưu.",
        "Mở bằng nút <strong>Lịch sử</strong>, nơi liệt kê 100 phiên mới nhất. Bạn xoá được một hoặc tất cả khi điều khiển đang tắt. Lịch sử chỉ để đọc: phiên mới không nhớ phiên trước.",
        { note: "Chữ mà skyhand đã gõ vào ứng dụng khác cũng nằm trong lịch sử, và tệp không được mã hoá: <code>~/.local/share/skyhand/history.db</code>." },
      ],
    },
    {
      id: "privacy",
      title: "Riêng tư",
      blocks: [
        "Gemini Live chạy trên máy chủ của Google, nên skyhand không hoạt động ngoại tuyến. Với gói miễn phí, Google dùng những gì nhận được để cải thiện sản phẩm.",
        { h: ["sent", "Những gì gửi tới Gemini"] },
        {
          list: [
            "giọng nói của bạn, khi micro bật trong phiên;",
            "hình toàn màn hình trong phiên, tối đa một hình mỗi giây và thêm một hình ngay sau mỗi thao tác;",
            "tin nhắn bạn gõ;",
            "trên COSMIC, tên và tiêu đề cửa sổ đang dùng, sau mỗi thao tác.",
          ],
        },
        "Trước khi bắt đầu, hãy đóng trình quản lý mật khẩu, tệp bí mật và các cuộc trò chuyện riêng.",
        { h: ["watching", "Khi nào màn hình bị xem"] },
        "Trong ứng dụng trên COSMIC, skyhand xem từ lúc bấm Bắt đầu tới khi phiên kết thúc. Không có hộp thoại nào; cửa sổ hiện “Đang xem màn hình”. Trên hệ khác, màn hình có thể vẫn được chia sẻ giữa các phiên, nhưng không có phiên thì không hình nào được gửi. <strong>Ngừng chia sẻ</strong> để kết thúc việc đó.",
        { h: ["kept", "Những gì ở lại trên máy"] },
        "Khoá API, cài đặt và lịch sử. Chương trình khác chạy dưới tài khoản của bạn đọc được chúng. Trang chỉ được phục vụ trên máy này, và chỉ mở được phiên khi có mã truy cập, mã này đổi mỗi lần skyhand khởi động.",
      ],
    },
    {
      id: "trouble",
      title: "Xử lý sự cố",
      blocks: [
        `Trước hết hãy chạy <a href="#doctor">lệnh kiểm tra</a>. Nó chỉ ra phần lớn các lỗi này.`,
        {
          table: {
            head: ["Bạn thấy", "Cách xử lý"],
            rows: [
              ["“skyhand cần thêm một bước”", "Chạy các lệnh nó hiện rồi bấm <strong>Thử lại</strong>. Các lệnh cũng được in ra terminal."],
              ["Không dùng được <code>/dev/uinput</code> dù đã có luật", "Khởi động lại máy."],
              ["“Cổng 8765 đang được dùng”", "Một skyhand khác đang chạy. Nếu đó là dịch vụ nền, tắt nó bằng <code>systemctl --user stop skyhand</code>."],
              ["AppImage báo không dùng được sandbox của Chromium", "Cài gói .deb."],
              ["Thiếu khoá API, hoặc Gemini từ chối khoá", "Kết thúc phiên, đợi vài giây rồi dán khoá trong <strong>Cài đặt</strong>."],
              ["Đã hết hạn mức miễn phí của Gemini", "Đợi rồi thử lại sau."],
              ["Không bật được điều khiển vì có màn hình thứ hai", "Chỉ để lại một màn hình."],
              ["skyhand không gõ phím", "Nó không biết cửa sổ nào đang được chọn. Hãy chắc rằng đây là phiên Wayland."],
              ["Nó không bấm vào chỗ có video đang chạy", "Tạm dừng video, hoặc tự bấm."],
              ["Nó nghe thấy giọng của chính nó", "Đeo tai nghe."],
              ["<code>make setup</code> báo Node.js không hợp", "Cài Node.js 22.22.2+, 24.15+ hoặc 26+."],
              ["<code>make package</code> lỗi vì <code>/dev/uinput</code> thiếu hoặc không ghi được", "Gói đã dựng xong, chỉ bước kiểm tra là lỗi. Thêm <code>CHECK_FLAGS=--without-input</code>."],
            ],
          },
        },
        `Vẫn chưa được? <a href="${REPO}/issues">Mở một issue</a> kèm kết quả kiểm tra. Đừng bao giờ gửi khoá API hay link mà skyhand in ra.`,
      ],
    },
    {
      id: "faq",
      title: "Câu hỏi thường gặp",
      blocks: [
        { h: ["faq-cost", "Có mất tiền không?"] },
        "skyhand là mã nguồn mở theo giấy phép MIT. Gemini chạy bằng khoá API của bạn, nên áp dụng hạn mức và giá của Google cho khoá đó.",
        { h: ["faq-systems", "Có chạy trên hệ khác, Windows hay macOS không?"] },
        "skyhand được làm cho Linux với Wayland và mới thử trên Pop!_OS COSMIC. Việc quản lý cửa sổ và nút DỪNG trên màn hình cần COSMIC. Không có bản cho Windows hay macOS.",
        { h: ["faq-local", "Có dùng được AI khác, hoặc AI chạy trên máy mình không?"] },
        "Không. skyhand chỉ dùng được với Gemini Live.",
        { h: ["faq-wrong", "Nó có thể làm việc tôi không yêu cầu không?"] },
        "Có. AI có thể hiểu sai ý bạn, nhắm trượt, hoặc làm theo chữ trên một trang web. Việc duyệt và nút dừng giảm rủi ro chứ không loại bỏ. Hãy tự kiểm tra những việc quan trọng, kể cả khi nó nói là đã xong.",
        { h: ["faq-google", "skyhand có phải của Google không?"] },
        "Không. Đây là dự án độc lập. Gemini là nhãn hiệu của Google.",
      ],
    },
    {
      id: "develop",
      title: "Phát triển",
      blocks: [
        `Chuẩn bị dự án như ở mục <a href="#source">Từ mã nguồn</a>. Các kiểm tra này phải đạt thì một thay đổi mới tính là xong:`,
        { code: "check", name: "Kiểm thử" },
        "Các bài kiểm thử không cần khoá API và không bao giờ động tới chuột, bàn phím hay màn hình thật. Để chạy ứng dụng desktop từ mã nguồn, lần này thì có thao tác trên máy bạn:",
        { code: "app", name: "Ứng dụng desktop" },
        {
          table: {
            head: ["Thư mục", "Là gì"],
            rows: [
              ["<code>src/skyhand/</code>", "máy chủ, viết bằng Python: phiên Gemini, việc duyệt, chuột và bàn phím, chụp màn hình"],
              ["<code>web/</code>", "trang giao diện, viết bằng React"],
              ["<code>desktop/</code>", "ứng dụng Electron bao quanh cả hai"],
              ["<code>site/</code>", "trang web này"],
              ["<code>packaging/</code>", "các gói và bước kiểm tra gói"],
            ],
          },
        },
        `Đọc ${file("CONTRIBUTING.md")} trước khi mở pull request, và ${file("AGENTS.md")} để biết các quy tắc an toàn mà mã phải giữ. Báo lỗi bảo mật theo ${file("SECURITY.md")}. ${file("CHANGELOG.md")} ghi các thay đổi. Các tệp này viết bằng tiếng Anh.`,
      ],
    },
  ],
});

/** `released`: whether there is anything to download. */
export const DOCS: Record<Lang, (released: boolean) => Docs> = { en, vi };
