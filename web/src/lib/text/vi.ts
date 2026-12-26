import type { Text } from "./en";

const locale = "vi";
const number = (value: number) => value.toLocaleString(locale);

const REOPEN = "Hãy đóng rồi mở lại cửa sổ ứng dụng, hoặc mở đúng link Skyhand in ra.";
const CAN_TYPE = "Bạn vẫn có thể gõ tin nhắn.";

export const vi: Text = {
  locale,

  start: "Bắt đầu",
  cancel: "Huỷ",
  settings: "Cài đặt",
  history: "Lịch sử",
  activity: "Hoạt động",
  conversation: "Hội thoại",
  status: "Trạng thái",
  panels: "Bảng",

  dock: {
    label: "Điều khiển phiên",
    end: "Kết thúc",
    typeOnly: "Chỉ gõ chữ",
    typeOnlyLabel: "Chỉ gõ chữ, không dùng micro",
    typeOnlyTitle: "Bắt đầu mà không dùng micro",
    allowControl: "Cho phép điều khiển",
    stopTitle: "Dừng ngay mọi thao tác",
  },

  bar: {
    watching: "Đang xem màn hình",
    armed: "Đang cho phép điều khiển",
    level: (name) => `Mức quyền: ${name}. Đổi`,
    timer: "Thời gian phiên",
    idle: "Chưa kết nối",
    ended: "Đã kết thúc",
    error: "Lỗi",
    starting: "Đang bắt đầu",
    connected: "Đã kết nối",
    connecting: "Đang kết nối",
    reconnecting: "Đang kết nối lại",
  },

  stage: {
    stopped: "Phiên đã dừng",
    ended: "Phiên đã kết thúc",
    startAgain: "Bấm Bắt đầu để mở phiên mới.",
    failed: "Phiên dừng vì lỗi",
    tryAgain: "Gemini báo lỗi. Bấm Bắt đầu để thử lại.",
    error: "Có lỗi",
    geminiError: "Gemini báo lỗi.",
    starting: "Đang bắt đầu…",
    pickAndMic: "Chọn toàn màn hình rồi cho phép dùng micro.",
    pick: "Chọn toàn màn hình.",
    almost: "Sắp xong rồi.",
    reconnecting: "Đang kết nối lại…",
    deaf: "Lúc này nói “dừng” không có tác dụng.",
    howToStop: "Để dừng, dùng nút STOP, phím Esc hoặc phím tắt.",
    connecting: "Đang kết nối…",
    almostTalk: "Sắp nói được rồi.",
    waiting: "Chờ bạn cho phép",
    nothingDone: "Chưa có gì được thực hiện.",
    acting: "Đang thao tác",
    sayStop: "Nói “dừng” để dừng ngay.",
    pressStop: "Bấm STOP hoặc phím Esc để dừng ngay.",
    speaking: "Đang nói",
    answering: "Đang trả lời",
    interrupt: "Cứ nói để ngắt lời.",
    interruptTyping: "Gửi tin nhắn để ngắt lời.",
    ready: "Sẵn sàng",
    readyArmed: "Micro đang tắt. Hãy gõ việc bạn muốn làm.",
    readyOff: "Micro đang tắt. Hãy gõ câu hỏi, hoặc bật điều khiển để Skyhand dùng chuột và phím.",
    listening: "Đang nghe",
    listeningArmed: "Hãy nói việc bạn muốn làm.",
    listeningOff: "Bật điều khiển để Skyhand dùng chuột và phím.",
    sharing:
      "Màn hình vẫn đang chia sẻ để lần sau khỏi chọn lại. Hình không được gửi đi khi không có phiên.",
    stopSharing: "Ngừng chia sẻ",
    limit: "Đã hết lượt thao tác.",
    limitText:
      "Hãy nói hoặc gõ một câu, ví dụ “làm tiếp đi”, để Skyhand được làm tiếp. Công tắc điều khiển không cấp thêm lượt.",
  },

  welcome: {
    title: "Nói hoặc gõ để điều khiển máy tính",
    mic: "Cho phép micro",
    micText: "Skyhand nghe bạn nói và trả lời bằng giọng nói. Không có micro thì vẫn gõ được.",
    share: "Chia sẻ màn hình",
    shareText: ["Chọn ", "toàn màn hình", ", không chọn cửa sổ hay tab."],
    served: "Để Skyhand xem màn hình",
    servedText:
      "Trong lúc có phiên, hình toàn màn hình được gửi tới Google. Skyhand không hỏi lại mỗi lần.",
    control: "Bật điều khiển",
    controlText:
      "Tắt thì Skyhand chỉ xem và trả lời. Khi nào nó hỏi bạn: chọn ở góc trên bên phải.",
    controlFull:
      "Ở mức Toàn quyền, điều khiển tự bật và Skyhand không hỏi. Đổi mức ở góc trên bên phải.",
    privacy:
      "Với gói Gemini miễn phí, Google có thể dùng giọng nói, tin nhắn và hình màn hình của bạn để cải thiện sản phẩm. Hãy đóng những gì riêng tư trước khi bắt đầu.",
  },

  feed: {
    label: "Danh sách thao tác",
    empty: "Chưa có thao tác nào. Mỗi lần dùng chuột hay phím sẽ được ghi ở đây.",
    failed: "Thất bại",
    done: "Thành công",
    noWindow: "Chưa thấy cửa sổ của nó ở phía trước",
  },

  transcript: {
    empty: "Lời bạn nói, tin nhắn bạn gõ và câu trả lời sẽ hiện ở đây.",
    toEnd: "Xuống cuối",
    you: "Bạn",
  },

  preview: {
    toggle: "Màn hình đang chia sẻ",
    label: "Hình thu nhỏ của màn hình",
  },

  composer: {
    label: "Soạn tin nhắn",
    locked: "Skyhand đang thao tác nên ô này tạm khoá.",
    tooLong: (length, max) => `Quá dài: ${number(length)}/${number(max)}`,
    tooLongStatus: (max) => `Tin nhắn quá dài, tối đa ${number(max)} ký tự.`,
    message: "Tin nhắn",
    placeholder: "Nhắn cho Skyhand",
    placeholderOff: "Gửi được khi phiên đang chạy",
    mic: "Micro",
    micOn: "Bật micro",
    micOff: "Tắt micro",
    speaker: "Loa",
    speakerOn: "Bật loa",
    speakerOff: "Tắt loa",
    hint: "Gõ chữ không duyệt được: hãy nói hoặc bấm nút.",
    send: "Gửi",
    sendTitle: "Gửi (Enter). Xuống dòng: Shift+Enter",
  },

  confirm: {
    title: "Cho phép thao tác này?",
    allowed: "Đã cho phép",
    arguments: "Tham số",
    characters: (count) => `${number(count)} ký tự`,
    typed: "Chữ Skyhand đã gõ từ lần Enter trước",
    typedBefore: "Đã gõ trước lần Enter đó, có thể vẫn chưa gửi ở cửa sổ khác",
    typedEdited:
      "Chữ trên có thể không đúng hẳn: Skyhand còn nhấn phím sửa hoặc di chuyển con trỏ.",
    typedUnseen:
      "Ô đang nhập có thể có chữ không hiện ở đây: Skyhand đã nhấn phím sửa hoặc di chuyển con trỏ.",
    noArguments: "Không có tham số.",
    more: "Còn nữa, cuộn xuống",
    cancel: "Huỷ và tắt điều khiển",
    deny: "Từ chối",
    allow: "Cho phép",
    delayClick: (seconds) =>
      `Bấm nút thì có ${seconds} giây để đưa cửa sổ cần bấm ra trước, nếu nó đang bị che.`,
    delayKeys: (seconds) => `Bấm nút thì có ${seconds} giây để quay lại cửa sổ cần thao tác.`,
    timeout: "Sau 30 giây không trả lời là từ chối.",
    unseen: "Chưa thấy chỗ sắp bấm thì không duyệt được. Hãy từ chối rồi bảo Skyhand làm lại.",
    phrase: (code) => `cho phép ${code}`,
    say: (phrase) => `Nói “${phrase}”`,
    readFirst: "Xem hết để hiện câu nói",
    repeat:
      "Chưa nhận câu vừa rồi vì Skyhand đang nói. Đợi Skyhand nói xong rồi nói lại, hoặc bấm nút.",
    quiet: "Nói xong thì im lặng một chút. Nói “không” để từ chối.",
    voiceOff: "Không duyệt bằng giọng nói được nữa. Chỉ nút bên dưới mới cho phép được.",
    micOff: "Micro đang tắt. Chỉ nút bên dưới mới cho phép được.",
    empty: "(trống)",
    uncover: "Để lộ chỗ sắp bấm",
    clickWindow: "Bấm vào cửa sổ cần thao tác",
    running: "Đang thực hiện…",
    uncoverText:
      "Nếu bị che, hãy đưa cửa sổ đó ra trước. Không bị che thì cứ để yên. Bảng này sẽ tự ẩn trước khi bấm. Chỗ đó khác trong hình thì Skyhand không bấm.",
    keysText: "Phím sẽ được gửi tới cửa sổ đang chọn khi đếm xong.",
  },

  target: {
    missing: "Không có hình chỗ sắp bấm.",
    label: (place, x, y) =>
      `Hình màn hình quanh ${
        { click: "chỗ sắp bấm", from: "chỗ bắt đầu kéo", to: "chỗ thả" }[place]
      }, đánh dấu tại ${x}, ${y}`,
    from: "Kéo từ đây",
    to: "Thả ở đây",
  },

  levels: {
    title: "Skyhand hỏi bạn khi nào?",
    ask: {
      name: "Hỏi tất cả",
      text: "Hỏi trước mỗi cú bấm chuột, kéo thả, mở ứng dụng và các phím có tác dụng như vậy.",
    },
    needed: {
      name: "Cần thiết",
      text: "Tự bấm chuột, gõ chữ và mở ứng dụng thông thường. Vẫn hỏi trước Enter, Delete, phần lớn phím tắt, đoạn chữ nhiều dòng, và trước khi mở terminal hay ứng dụng tương tự.",
    },
    full: {
      name: "Toàn quyền",
      text: "Không hỏi gì cả. Điều khiển tự bật khi bắt đầu phiên.",
    },
    warning:
      "Skyhand có thể tự gửi, xoá hay thanh toán, và có lỗi thì có khi không lấy lại được. Dừng bằng STOP, Esc hoặc nói “dừng”.",
    paused: "Điều khiển tạm dừng trong lúc bạn chọn.",
    keep: "Giữ nguyên",
    use: (name) => `Dùng “${name}”`,
    refused: "Chưa đổi được mức quyền: Skyhand vừa thao tác. Đợi vài giây rồi thử lại.",
    failed: "Chưa đổi được mức quyền: không kết nối được với Skyhand.",
    unsaved: "Đã đổi mức quyền, nhưng không lưu được: lần mở sau có thể là mức khác.",
  },

  key: {
    needed: "Cần khoá API Gemini",
    neededText:
      "Skyhand dùng Gemini của Google để nghe và xem màn hình, nên cần một khoá API của bạn. Bạn chỉ phải thêm một lần.",
    later: "Để sau",
    openSettings: "Mở Cài đặt",
    title: "Khoá API Gemini",
    asking: "Đang hỏi máy chủ…",
    set: "Đã có khoá.",
    unset: "Chưa có khoá.",
    where: ["Tạo khoá tại ", ". Khoá chỉ được lưu trên máy này và không hiện lại ở đây."],
    label: "Khoá API",
    labelNew: "Khoá API mới",
    paste: "Dán khoá vào đây",
    pasteNew: "Dán khoá mới để thay",
    locked:
      "Không đổi khoá được khi đang có phiên, để Skyhand không tự đổi. Hãy bấm Kết thúc rồi đợi vài giây.",
    saved: "Đã lưu. Phiên sau sẽ dùng khoá này.",
    close: "Đóng",
    save: "Lưu khoá",
    replace: "Thay khoá",
    invalid: "Khoá API không hợp lệ. Hãy dán đúng khoá, không có khoảng trắng hay xuống dòng.",
    refused: "Chưa lưu: đang có phiên, hoặc phiên vừa kết thúc. Đợi vài giây rồi dán lại.",
    unsaved: "Chưa lưu được khoá: không ghi được file trong ~/.config/skyhand.",
    failed: "Chưa lưu được khoá: không kết nối được với Skyhand.",
  },

  language: {
    title: "Ngôn ngữ",
    locked: "Không đổi ngôn ngữ được khi đang có phiên.",
    refused: "Chưa đổi được ngôn ngữ: đang có phiên. Hãy kết thúc phiên rồi thử lại.",
    failed: "Chưa đổi được ngôn ngữ: không kết nối được với Skyhand.",
  },

  hearing: {
    title: "Tôi nói",
    text: "Khi chọn một ngôn ngữ, Skyhand chỉ nghe ngôn ngữ đó, để tiếng ồn không bị hiểu thành tiếng khác.",
    any: "Tự động",
    locked: "Không đổi ngôn ngữ bạn nói được khi đang có phiên.",
    refused: "Chưa đổi được: đang có phiên. Hãy kết thúc phiên rồi thử lại.",
    failed: "Chưa đổi được: không kết nối được với Skyhand, hoặc Skyhand không lưu được.",
  },

  idle: {
    title: "Kết thúc phiên bị bỏ quên",
    text: "Sau chừng này thời gian bạn không nói, không nhắn và không có thao tác nào, phiên sẽ kết thúc và điều khiển tắt.",
    minutes: (count) => `${number(count)} phút`,
    never: "Không bao giờ",
    locked: "Không đổi được khi đang có phiên, để Skyhand không tự đổi.",
    refused: "Chưa đổi được: đang có phiên, hoặc phiên vừa kết thúc. Đợi vài giây rồi thử lại.",
    failed: "Chưa đổi được: không kết nối được với Skyhand, hoặc Skyhand không lưu được.",
  },

  past: {
    list: "Danh sách",
    deleteAll: "Xoá tất cả",
    close: "Đóng lịch sử",
    closeTitle: "Đóng (Esc)",
    armed: "Skyhand đang được phép điều khiển. Tắt điều khiển để xoá.",
    notDeleted: (why) => `Chưa xoá được. ${why}`,
    empty:
      "Chưa có phiên nào được lưu. Lời nói, tin nhắn và thao tác của mỗi phiên sẽ được lưu trên máy này.",
    sessions: "Các phiên",
    choose: "Chọn một phiên để xem lại.",
    untitled: "Không có lời của bạn",
    items: (count) => `${number(count)} mục`,
    deleteOne: "Xoá phiên này",
    content: "Nội dung phiên",
    controlOn: "Điều khiển bật",
    controlOff: "Điều khiển tắt",
    whileActing: ", ngay lúc Skyhand thao tác",
    allowed: "Đã cho phép",
    denied: "Không được cho phép",
    askAll: "Xoá tất cả các phiên đã lưu?",
    askOne: "Xoá phiên này?",
    forGood: "Không lấy lại được.",
    yesAll: "Xoá hết",
    yesOne: "Xoá",
    loading: "Đang tải…",
    retry: "Thử lại",
    unreadable: "Không đọc được lịch sử trên máy.",
    unreachable: "Không kết nối được với Skyhand.",
    gone: "Phiên này không còn nữa.",
    refused: "Skyhand đang được phép điều khiển. Tắt điều khiển rồi thử lại.",
  },

  seconds: (ms) => `${(ms / 1000).toLocaleString(locale, { maximumFractionDigits: 2 })} giây`,

  numbers: {
    tab: "Số liệu",
    views: "Cách xem lịch sử",
    period: (days) => `${number(days)} ngày qua`,
    caveat: "Skyhand biết đã gửi thao tác gì và mất bao lâu, không biết kết quả có đúng ý bạn không.",
    empty:
      "Chưa có số liệu. Skyhand đo từng phiên và giữ kết quả trên máy này trong 30 ngày.",
    notMeasured: "chưa đo",
    sessions: "Số phiên",
    turns: (count, interrupted) =>
      `${number(count)} lượt trả lời, ${number(interrupted)} lượt bị ngắt lời`,
    lost: "Mất kết nối",
    lostOf: (tried, fatal) => `trên ${number(tried)} lần kết nối; ${number(fatal)} lần làm phiên kết thúc`,
    first: "Thời gian chờ phản hồi đầu",
    median: "Trung vị",
    within: (time) => `trung vị; 95% trong vòng ${time}`,
    approvals: "Lần bạn cho phép",
    approvalsOf: (asked) => `trên ${number(asked)} lần hỏi`,
    answered: (time) => `trung vị trả lời sau ${time}`,
    tokens: "Số token",
    tokensOf: (prompt, response) => `${number(prompt)} vào, ${number(response)} ra`,
    cost: "Chi phí",
    money: (usd) =>
      usd.toLocaleString(locale, { style: "currency", currency: "USD", maximumFractionDigits: 2 }),
    estimate: "ước tính, theo giá trả phí",
    daily: "Thao tác mỗi ngày",
    fine: "Không lỗi",
    errors: "Lỗi",
    day: "Ngày",
    asTable: "Xem các ngày dạng bảng",
    dayText: (calls, errors, sessions) =>
      `${number(calls)} thao tác, ${number(errors)} lỗi, ${number(sessions)} phiên`,
    tools: "Theo công cụ",
    toolsNote: "Thời gian chỉ tính thao tác đã gửi, không tính lúc chờ bạn cho phép.",
    noTools: "Không có thao tác nào trong thời gian này.",
    tool: "Công cụ",
    count: "Số lần",
    unchanged: "Màn hình không đổi",
    p95: "95% trong vòng",
  },

  trace: {
    tab: "Diễn biến",
    views: "Cách xem phiên",
    label: "Diễn biến của phiên",
    empty:
      "Phiên này không có diễn biến. Diễn biến bị xoá sau 30 ngày, và không được lưu khi đã tắt tính năng này.",
    connect: "Đang kết nối",
    resumed: "Kết nối lại cuộc hội thoại đang có",
    app: (version) => `bản Skyhand ${version}`,
    level: (name) => `mức “${name}”`,
    instruction: "Chỉ dẫn cho model",
    tools: (count) => `${number(count)} công cụ đưa cho model`,
    connected: "Đã kết nối",
    lost: "Mất kết nối",
    fatal: "Phiên đã kết thúc vì lỗi này.",
    note: "Skyhand nhắn cho model",
    turn: (n) => `Lượt${n === null ? "" : ` ${number(n)}`} của model`,
    ends: { complete: "trọn vẹn", interrupted: "bị ngắt lời", lost: "đứt cùng kết nối" },
    first: (time) => `phản hồi đầu sau ${time}`,
    heard: (time) => `gửi ${time} âm thanh`,
    spoken: (time) => `nhận ${time} lời nói`,
    pictures: (count, bytes) =>
      `gửi ${number(count)} hình (${number(Math.round(bytes / 1024))} KB)`,
    sent: "Đã gửi",
    unchanged: "Đã gửi, nhưng màn hình không đổi",
    neverRan: "Không chạy",
    withdrawn: "Model đã rút lại",
    arguments: "Model yêu cầu gì",
    result: "Kết quả",
    told: "Model được báo gì",
    toldNothing: "Model không nhận được câu trả lời.",
    picture: (bytes) => `Kèm hình màn hình (${number(Math.round(bytes / 1024))} KB)`,
    none: "không có",
    steps: "Các bước",
    wait: "Chờ đến lượt",
    approval: "Chờ bạn cho phép",
    act: "Thực hiện",
    look: "Chờ hình mới",
    total: "Tổng cộng",
    approvals: {
      voice: "Bạn đã cho phép bằng giọng nói.",
      button: "Bạn đã cho phép bằng nút.",
      refused: "Không được cho phép.",
    },
    usage: "Số token được báo",
    counts: {
      prompt: "vào",
      cached: "từ bộ nhớ đệm",
      response: "ra",
      tool: "kết quả công cụ",
      thoughts: "suy nghĩ",
      total: "tổng",
    },
    tokens: (count) => `${number(count)} token`,
  },

  toast: {
    close: "Đóng thông báo",
    unsaved:
      "Phiên này không được lưu vào lịch sử nữa. Hãy kiểm tra dung lượng ổ đĩa. Bạn vẫn dùng tiếp được.",
    noKeys:
      "Không biết cửa sổ nào đang được chọn, nên Skyhand không gõ phím. Skyhand cần phiên Wayland.",
    lockUnseen:
      "Skyhand không nhận ra được khi màn hình khoá, nên phiên không tự kết thúc lúc đó. Bấm Kết thúc trước khi rời máy.",
    noStopButton:
      "Không hiện được nút STOP trên màn hình. Để dừng, hãy nói “dừng”, dùng biểu tượng trên khay hoặc nút STOP trong cửa sổ này.",
  },

  broken: {
    text: "Giao diện gặp lỗi nên phiên đã kết thúc và điều khiển đã tắt.",
    reopen: "Mở lại giao diện",
    stopped: "Đã dừng.",
    failed: "Không gọi được Skyhand. Hãy tắt hẳn chương trình.",
  },

  session: {
    noToken: `Thiếu mã truy cập. ${REOPEN}`,
    unreachable: `Không kết nối được. ${REOPEN}`,
    pickMonitor: "Hãy chia sẻ toàn màn hình, không phải cửa sổ hay tab.",
    noFrames: "Không gửi được hình màn hình. Hãy kết thúc rồi bắt đầu lại.",
    speakerRefused: "Chưa đổi được loa: Skyhand đang thao tác. Đợi vài giây rồi bấm lại.",
    micRefused: "Chưa đổi được micro: Skyhand đang thao tác. Đợi vài giây rồi bấm lại.",
    manyMonitors:
      "Không bật điều khiển: máy có nhiều màn hình mà ở đây Skyhand không phân biệt được, nên có thể bấm nhầm sang màn hình khác. Hãy chỉ để một màn hình, hoặc dùng ứng dụng trên COSMIC.",
    monitorsChanged:
      "Vừa cắm, rút hoặc sắp xếp lại màn hình, nên điều khiển đã tắt. Bật lại để tiếp tục.",
    noSession: "Chưa gửi: chưa có phiên nào đang chạy.",
    checkMonitor:
      "Trình duyệt không cho biết bạn đang chia sẻ gì. Hãy chắc chắn đã chọn toàn màn hình.",
    sharingEnded: "Đã ngừng chia sẻ màn hình.",
    idleEnd: (minutes) =>
      `Bạn không nói hay nhắn gì trong ${number(minutes)} phút, nên Skyhand đã kết thúc phiên và tắt điều khiển. Bấm Bắt đầu để tiếp tục.`,
    suspendEnd:
      "Máy vừa ở chế độ ngủ, nên Skyhand đã kết thúc phiên và tắt điều khiển. Bấm Bắt đầu để tiếp tục.",
    lockEnd:
      "Màn hình đã khoá, hoặc Skyhand không còn biết nó có khoá không, nên đã kết thúc phiên và tắt điều khiển. Bấm Bắt đầu để tiếp tục.",
    micEnded: "Micro đã ngắt.",
    busy: "Skyhand đang bận với một cửa sổ khác.",
    lost: "Mất kết nối với Skyhand.",
    screenDenied: "Bạn chưa cho phép chia sẻ màn hình.",
    notStarted: (error) => `Không bắt đầu được (${error || "lỗi không rõ"}).`,
    micDenied: `Bạn chưa cho phép dùng micro. ${CAN_TYPE}`,
    micMissing: `Không tìm thấy micro. ${CAN_TYPE}`,
    micFailed: `Không mở được micro. ${CAN_TYPE}`,
    textBusy: "Chưa gửi: Skyhand đang thao tác hoặc đang kết nối lại. Đợi vài giây rồi gửi lại.",
    textEcho: "Chưa gửi: tin này trùng với chữ Skyhand vừa gõ. Hãy nói câu đó hoặc viết khác đi.",
  },

  actions: {
    move: "Di chuột",
    drag: "Kéo thả",
    type_text: "Gõ chữ",
    press_keys: "Nhấn phím",
    open_app: "Mở ứng dụng",
    switch_screen: "Sang màn hình khác",
    click: "Bấm chuột",
    doubleClick: "Bấm đúp",
    rightClick: "Bấm chuột phải",
    doubleRightClick: "Bấm đúp chuột phải",
    middleClick: "Bấm chuột giữa",
    doubleMiddleClick: "Bấm đúp chuột giữa",
    scroll: "Cuộn",
    scrollUp: "Cuộn lên",
    scrollDown: "Cuộn xuống",
  },

  errors: {
    controlOff: "Điều khiển đang tắt",
    otherScreen: "Chưa làm: đang xem một màn hình khác",
    offScreen: "Chưa bấm: con trỏ không ở yên trên đúng màn hình",
    windowElsewhere: "Chưa gõ: cửa sổ đang dùng nằm ở màn hình khác",
    denied: "Bạn chưa cho phép",
    stopped: "Đã dừng",
    busy: "Đang bận, thao tác bị bỏ qua",
    blockedKeys: "Tổ hợp phím bị chặn",
    changed: "Chưa bấm: chỗ đó trên màn hình vừa thay đổi",
    noFrame: "Chưa bấm: chưa có hình màn hình mới",
    noApp: "Chưa mở: không có ứng dụng nào tên như vậy",
    manyApps: "Chưa mở: có nhiều ứng dụng khớp tên đó",
    notStarted: "Chưa mở: không khởi động được ứng dụng",
    limit: "Hết lượt thao tác",
  },

  controlBy: {
    button: "bấm nút dừng",
    switch: "bấm công tắc",
    start: "tự bật khi bắt đầu phiên",
    esc: "phím Esc trong cửa sổ Skyhand",
    monitor: "cắm, rút hoặc sắp xếp lại màn hình",
    level: "đổi mức quyền",
    idle: "phiên tự kết thúc vì bạn không có ở đó",
    suspend: "máy đã ngủ",
    lock: "màn hình đã khoá, hoặc không theo dõi được nữa",
    word: "nói hoặc gõ “dừng”",
    overlay: "nút STOP trên màn hình",
    shortcut: "phím tắt hoặc biểu tượng trên khay",
    other: "trang Skyhand",
  },

  hints: {
    quota: "Đã hết hạn mức miễn phí của Gemini. Hãy thử lại sau.",
    key: "Thiếu khoá API, hoặc Gemini từ chối khoá này. Hãy đổi khoá trong Cài đặt, ở góc trên bên phải.",
    model: "Không tìm thấy model. Hãy kiểm tra GEMINI_MODEL.",
  },
};
