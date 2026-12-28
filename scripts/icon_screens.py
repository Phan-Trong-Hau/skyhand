"""Made-up desktops full of small buttons that show only an icon, for probe_icons.py.

Every desktop has a panel with status icons, two windows with their buttons and a dock. The
same seed always gives the same one. icons.json holds the shapes of Lucide's icons as SVG paths.
"""

import json
import math
import random
import re
from dataclasses import dataclass
from functools import cache
from itertools import pairwise
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT = 1920, 1080
KINDS = ("format", "window", "tab", "dock", "row", "tray", "sidebar", "mail", "player")
_SHAPES = json.loads(Path(__file__).with_name("icons.json").read_text())
_FINE = 8  # icons are drawn this much larger, then reduced

# What a user calls each, in English and in Vietnamese.
_NAMES = {
    "undo-2": ("undo", "hoàn tác"),
    "redo-2": ("redo", "làm lại"),
    "bold": ("bold", "in đậm"),
    "italic": ("italic", "in nghiêng"),
    "underline": ("underline", "gạch chân"),
    "strikethrough": ("strikethrough", "gạch ngang chữ"),
    "text-align-start": ("align left", "căn trái"),
    "text-align-center": ("align centre", "căn giữa"),
    "text-align-end": ("align right", "căn phải"),
    "text-align-justify": ("justify", "căn đều hai bên"),
    "list": ("bulleted list", "danh sách dấu chấm"),
    "list-ordered": ("numbered list", "danh sách đánh số"),
    "list-checks": ("checklist", "danh sách việc cần làm"),
    "link": ("insert link", "chèn liên kết"),
    "image": ("insert picture", "chèn ảnh"),
    "table": ("insert table", "chèn bảng"),
    "code": ("code", "mã nguồn"),
    "quote": ("quote", "trích dẫn"),
    "printer": ("print", "in ra giấy"),
    "save": ("save", "lưu"),
    "pencil": ("edit", "sửa"),
    "copy": ("copy", "sao chép"),
    "download": ("download", "tải xuống"),
    "share-2": ("share", "chia sẻ"),
    "trash": ("delete", "xoá"),
    "wifi": ("Wi-Fi", "Wi-Fi"),
    "bluetooth": ("Bluetooth", "Bluetooth"),
    "volume-2": ("volume", "âm lượng"),
    "battery-medium": ("battery", "pin"),
    "bell": ("notifications", "thông báo"),
    "keyboard": ("keyboard", "bàn phím"),
    "moon": ("dark mode", "chế độ tối"),
    "mic": ("microphone", "micro"),
    "files": ("files", "các tệp"),
    "search": ("search", "tìm kiếm"),
    "git-branch": ("source control", "quản lý mã nguồn"),
    "bug": ("debug", "gỡ lỗi"),
    "blocks": ("extensions", "tiện ích mở rộng"),
    "file-plus": ("new file", "tệp mới"),
    "folder-plus": ("new folder", "thư mục mới"),
    "rotate-cw": ("refresh", "làm mới"),
    "ellipsis": ("more", "thêm"),
    "archive": ("archive", "lưu trữ"),
    "mail-open": ("mark as read", "đánh dấu đã đọc"),
    "clock": ("snooze", "hoãn lại"),
    "tag": ("label", "gắn nhãn"),
    "flag": ("flag", "gắn cờ"),
    "reply": ("reply", "trả lời"),
    "reply-all": ("reply to all", "trả lời tất cả"),
    "forward": ("forward", "chuyển tiếp"),
    "shuffle": ("shuffle", "phát ngẫu nhiên"),
    "skip-back": ("previous track", "bài trước"),
    "rewind": ("rewind", "tua lại"),
    "play": ("play", "phát"),
    "fast-forward": ("fast forward", "tua tới"),
    "skip-forward": ("next track", "bài tiếp theo"),
    "repeat": ("repeat", "lặp lại"),
    "heart": ("like", "yêu thích"),
    "calculator": ("calculator", "máy tính bỏ túi"),
    "calendar": ("calendar", "lịch"),
    "camera": ("camera", "máy ảnh"),
    "terminal": ("terminal", "terminal"),
    "globe": ("web browser", "trình duyệt web"),
    "music": ("music", "nghe nhạc"),
    "message-square": ("messages", "tin nhắn"),
    "map": ("maps", "bản đồ"),
    "book-open": ("books", "sách"),
    "folder": ("file manager", "trình quản lý tệp"),
    "settings": ("settings", "cài đặt"),
    "minus": ("minimise", "thu nhỏ"),
    "square": ("maximise", "phóng to"),
    "x": ("close", "đóng"),
}
_FORMAT = (
    ("undo-2", "redo-2", "printer", "save"),
    ("bold", "italic", "underline", "strikethrough", "code"),
    ("text-align-start", "text-align-center", "text-align-end", "text-align-justify"),
    ("list", "list-ordered", "list-checks", "quote"),
    ("link", "image", "table"),
)
_TRAY = ("wifi", "volume-2", "bluetooth", "battery-medium", "bell", "keyboard", "mic", "moon")
_DOCK = (
    "calculator", "calendar", "camera", "terminal", "globe", "music",
    "message-square", "map", "book-open", "folder", "settings",
)  # fmt: skip
_ROW = ("pencil", "copy", "download", "share-2", "trash")
_ACTIVITY = ("files", "search", "git-branch", "bug", "blocks")
_EXPLORER = ("file-plus", "folder-plus", "rotate-cw", "ellipsis")
_MAIL = (
    "archive", "trash", "mail-open", "clock", "tag", "flag", "reply", "reply-all", "forward",
)  # fmt: skip
_PLAYER = (
    "shuffle", "skip-back", "rewind", "play", "fast-forward", "skip-forward", "repeat", "heart",
)  # fmt: skip
_CONTROLS = ("minus", "square", "x")
_WORDS = (
    "Invoices", "Budget", "Holiday", "Recipes", "Weather", "Garden", "Travel", "Lessons",
    "Photos", "Reports", "Science", "History", "Football", "Cinema", "Market", "Banking",
    "Health", "Poems", "Tickets", "Archive",
)  # fmt: skip
_TILES = ("#c0392b", "#d35400", "#b7950b", "#1e8449", "#117a65", "#1f618d", "#6c3483", "#34495e")

Box = tuple[int, int, int, int]


@dataclass(frozen=True)
class Target:
    kind: str
    box: Box  # what can be clicked, in pixels of the screen
    asked: dict[str, str]  # by language


@dataclass
class Desktop:
    image: Image.Image
    targets: list[Target]

    def at(self, x: float, y: float) -> Target | None:
        inside = (t for t in self.targets if t.box[0] <= x < t.box[2] and t.box[1] <= y < t.box[3])
        return next(inside, None)


def desktop(seed: int, kind: str) -> tuple[Desktop, Target]:
    """A desktop, and which of its targets of that kind to ask for."""
    rnd = random.Random(f"{seed} {kind}")
    painter = _Painter(rnd)
    painter.paint(kind)
    target = rnd.choice([t for t in painter.targets if t.kind == kind])
    return Desktop(painter.image, painter.targets), target


class _Painter:
    def __init__(self, rnd: random.Random):
        self.rnd = rnd
        dark = rnd.random() < 0.5
        self.back, self.surface, self.bar, self.ink, self.faint = (
            ("#20242c", "#2b2d31", "#36393f", "#dcdee2", "#8a8f98")
            if dark
            else ("#8fa7bf", "#ffffff", "#eceef1", "#33363b", "#8a8f98")
        )
        self.image = Image.new("RGB", (WIDTH, HEIGHT), self.back)
        self.draw = ImageDraw.Draw(self.image)
        self.targets: list[Target] = []

    def paint(self, kind: str) -> None:
        self._tray()
        self._dock()
        contents = {
            "format": self._editor,
            "row": self._files,
            "tab": self._browser,
            "sidebar": self._code,
            "mail": self._mail,
            "player": self._player,
        }
        first = kind if kind in contents else self.rnd.choice(list(contents))
        second = self.rnd.choice([other for other in contents if other != first])
        shown = [first, second]
        self.rnd.shuffle(shown)
        middle = self.rnd.randint(880, 1040)
        for name, left, right in zip(shown, (20, middle + 12), (middle, 1900), strict=True):
            top, bottom = self.rnd.randint(44, 120), self.rnd.randint(900, 1004)
            contents[name]((left, top, right, bottom))

    def _text(self, x: float, y: float, text: str, size: int = 13, fill: str = "") -> None:
        self.draw.text((x, y), text, font=_font(size), fill=fill or self.ink, anchor="lm")

    def _icon(self, name: str, box: Box, size: int, fill: str = "") -> None:
        mask = _icon_mask(name, size)
        x, y = (box[0] + box[2] - size) // 2, (box[1] + box[3] - size) // 2
        self.image.paste(Image.new("RGB", mask.size, fill or self.ink), (x, y), mask)

    def _button(
        self, kind: str, icon: str, box: Box, size: int, where: tuple[str, str], fill: str = ""
    ) -> None:
        self._icon(icon, box, size, fill)
        english, vietnamese = _NAMES[icon]
        asked = {
            "en": f"Click the {english} button {where[0]}.",
            "vi": f"Bấm nút {vietnamese} {where[1]}.",
        }
        self.targets.append(Target(kind, box, asked))

    def _strip(self, kind, icons, x, y, cell, size, where, down=False) -> int:
        """Buttons side by side, or one below the other; returns where they end."""
        for icon in icons:
            self._button(kind, icon, (x, y, x + cell, y + cell), size, where)
            x, y = (x, y + cell) if down else (x + cell, y)
        return y if down else x

    def _tray(self) -> None:
        self.draw.rectangle((0, 0, WIDTH, 31), fill="#17191d")
        self.draw.text(
            (WIDTH / 2, 16), "Tue 14 Oct  10:42", font=_font(13), fill="#eee", anchor="mm"
        )
        icons = self.rnd.sample(_TRAY, 6)
        for n, icon in enumerate(icons):
            x = WIDTH - 12 - 30 * (len(icons) - n)
            where = ("in the panel at the top right", "ở thanh trên cùng bên phải")
            self._button("tray", icon, (x, 1, x + 30, 31), 16, where, "#eeeeee")

    def _dock(self) -> None:
        apps = self.rnd.sample(_DOCK, 10)
        left = (WIDTH - 54 * len(apps)) // 2
        self.draw.rounded_rectangle((left - 8, 1018, WIDTH - left + 8, 1074), 12, fill="#17191d")
        for n, icon in enumerate(apps):
            box = (left + 54 * n + 4, 1023, left + 54 * n + 50, 1069)
            self.draw.rounded_rectangle(box, 10, fill=self.rnd.choice(_TILES))
            self._icon(icon, box, 26, "#ffffff")
            english, vietnamese = _NAMES[icon]
            asked = {
                "en": f"Click the {english} icon in the dock at the bottom.",
                "vi": f"Bấm biểu tượng {vietnamese} ở thanh dock bên dưới.",
            }
            self.targets.append(Target("dock", box, asked))

    def _window(self, box: Box, title: str) -> tuple[int, int, int, int]:
        """A window with its buttons; returns the rest of it."""
        left, top, right, bottom = box
        self.draw.rectangle(box, fill=self.surface, outline="#777b82")
        self.draw.rectangle((left, top, right, top + 34), fill=self.bar)
        self._text(left + 14, top + 17, title, 14)
        where = (f"in the title bar of the {title} window", f"trên thanh tiêu đề cửa sổ {title}")
        self._strip("window", _CONTROLS, right - 94, top + 2, 30, 14, where)
        return left, top + 35, right, bottom

    def _lines(self, box: Box, step: int = 26) -> None:
        """Text that is not asked for."""
        left, top, right, bottom = box
        for y in range(top + 20, bottom - 12, step):
            words = " ".join(self.rnd.choices(_WORDS, k=max(1, (right - left) // 90))).lower()
            self._text(left + 16, y, words, 13, self.faint)

    def _editor(self, box: Box) -> None:
        left, top, right, bottom = self._window(box, "Writer")
        x = left + 10
        groups = [self.rnd.sample(g, len(g)) if n % 2 else g for n, g in enumerate(_FORMAT)]
        self.rnd.shuffle(groups)
        for group in groups:
            where = ("in the toolbar of Writer", "trên thanh công cụ của Writer")
            x = self._strip("format", group, x, top + 5, 30, 16, where)
            self.draw.line((x + 5, top + 9, x + 5, top + 31), fill=self.faint)
            x += 11
        self._lines((left + 60, top + 50, right - 60, bottom))

    def _files(self, box: Box) -> None:
        left, top, right, bottom = self._window(box, "Files")
        names = [f"{a.lower()}-{b:02}.pdf" for a in _WORDS for b in (1, 2, 7, 11)]
        self.rnd.shuffle(names)
        step = self.rnd.choice((28, 32, 36))
        for y, name in zip(range(top + 12, bottom - step, step), names, strict=False):
            self._icon("file", (left + 12, y, left + 36, y + step), 16)
            self._text(left + 44, y + step / 2, name)
            self._text(right - 330, y + step / 2, f"{self.rnd.randint(2, 900)} kB", 13, self.faint)
            for n, icon in enumerate(_ROW):
                x = right - 150 + 26 * n
                where = (f"in the row of {name}", f"ở hàng {name}")
                self._button("row", icon, (x, y, x + 26, y + step), 15, where)

    def _browser(self, box: Box) -> None:
        left, top, right, bottom = self._window(box, "Browser")
        names = self.rnd.sample(_WORDS, 7)
        width = (right - left - 12) // len(names)
        self.draw.rectangle((left + 1, top, right - 1, top + 32), fill=self.bar)
        for n, name in enumerate(names):
            x = left + 6 + n * width
            self.draw.rectangle((x, top + 3, x + width - 3, top + 32), fill=self.surface)
            self._text(x + 8, top + 18, name, 12)
            close = (x + width - 25, top + 7, x + width - 5, top + 29)
            self._icon("x", close, 12)
            asked = {
                "en": f"Close the {name} tab with its x button.",
                "vi": f"Đóng thẻ {name} bằng nút x của nó.",
            }
            self.targets.append(Target("tab", close, asked))
        self._icon("arrow-left", (left + 8, top + 38, left + 36, top + 66), 16)
        self._icon("arrow-right", (left + 38, top + 38, left + 66, top + 66), 16)
        self.draw.rounded_rectangle((left + 110, top + 38, right - 60, top + 66), 12, fill=self.bar)
        self._text(left + 126, top + 52, f"https://{names[0].lower()}.example", 13)
        self._lines((left + 40, top + 76, right - 40, bottom), 34)

    def _code(self, box: Box) -> None:
        left, top, right, bottom = self._window(box, "Code")
        self.draw.rectangle((left + 1, top, left + 48, bottom - 1), fill=self.bar)
        where = ("in the sidebar of Code", "ở thanh bên của Code")
        self._strip("sidebar", _ACTIVITY, left + 2, top + 6, 46, 22, where, down=True)
        self._text(left + 60, top + 18, "PROJECT", 12)
        where = ("at the top of the file list in Code", "ở đầu danh sách tệp trong Code")
        self._strip("sidebar", _EXPLORER, left + 180, top + 6, 24, 15, where)
        names = [f"{word.lower()}.py" for word in self.rnd.sample(_WORDS, 18)]
        for y, name in zip(range(top + 48, bottom - 20, 24), names, strict=False):
            self._icon("file", (left + 60, y - 12, left + 80, y + 12), 13)
            self._text(left + 84, y, name)
        self.draw.line((left + 284, top, left + 284, bottom), fill=self.faint)
        self._lines((left + 290, top, right, bottom), 22)

    def _mail(self, box: Box) -> None:
        left, top, right, bottom = self._window(box, "Mail")
        self._lines((left, top + 40, left + 260, bottom), 40)
        self.draw.line((left + 270, top, left + 270, bottom), fill=self.faint)
        icons = self.rnd.sample(_MAIL, len(_MAIL))
        where = ("in the toolbar of Mail", "trên thanh công cụ của Mail")
        self._strip("mail", icons, left + 282, top + 6, 34, 18, where)
        self._lines((left + 290, top + 60, right, bottom), 30)

    def _player(self, box: Box) -> None:
        left, top, right, _ = self._window(box, "Player")
        middle = (left + right) // 2
        cover = (middle - 150, top + 60, middle + 150, top + 360)
        self.draw.rectangle(cover, fill=self.rnd.choice(_TILES))
        self._text(middle - 60, top + 390, " ".join(self.rnd.sample(_WORDS, 2)), 16)
        where = ("in the Player", "trong Player")
        x = middle - 20 * len(_PLAYER)
        self._strip("player", _PLAYER, x, self.rnd.randint(top + 420, top + 520), 40, 20, where)


@cache
def _font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.load_default(size)


@cache
def _icon_mask(name: str, size: int) -> Image.Image:
    scale = size * _FINE / 24
    mask = Image.new("L", (size * _FINE, size * _FINE))
    draw = ImageDraw.Draw(mask)
    for line in strokes(_SHAPES[name]):
        points = [(x * scale, y * scale) for x, y in line]
        draw.line(points, fill=255, width=round(2 * scale), joint="curve")
        for x, y in (points[0], points[-1]):  # round ends
            draw.ellipse((x - scale, y - scale, x + scale, y + scale), fill=255)
    return mask.resize((size, size), Image.Resampling.BOX)


def strokes(path: str) -> list[list[tuple[float, float]]]:
    """The lines of an SVG path, with its curves as many short ones."""
    tokens = re.findall(r"[a-zA-Z]|-?(?:\d*\.\d+|\d+)", path)
    lines: list[list[tuple[float, float]]] = []
    at, n, command = (0.0, 0.0), 0, ""
    while n < len(tokens):
        if tokens[n].isalpha():
            command, n = tokens[n], n + 1
        if command in "zZ":
            lines[-1].append(lines[-1][0])
            at = lines[-1][0]
            continue
        count = {"m": 2, "l": 2, "h": 1, "v": 1, "c": 6, "q": 4, "a": 7}[command.lower()]
        if command in "aA":  # "a1 1 0 0113 4": its two flags need no space after them
            values, n = _arc_numbers(tokens, n)
        else:
            values, n = [float(token) for token in tokens[n : n + count]], n + count
        base = at if command.islower() else (0.0, 0.0)
        kind = command.lower()
        if kind == "h":
            end = (base[0] + values[0], at[1])
        elif kind == "v":
            end = (at[0], base[1] + values[0])
        else:
            end = (base[0] + values[-2], base[1] + values[-1])
        if kind == "m":
            lines.append([end])
            command = "l" if command == "m" else "L"
        elif kind in "cq":
            pairs = zip(values[::2], values[1::2], strict=True)
            lines[-1] += _bezier([at, *((base[0] + x, base[1] + y) for x, y in pairs)])
        elif kind == "a":
            lines[-1] += _arc(at, end, *values[:2], bool(values[3]), bool(values[4]))
        else:
            lines[-1].append(end)
        at = end
    return lines


def _arc_numbers(tokens: list[str], n: int) -> tuple[list[float], int]:
    values: list[float] = []
    rest = list(tokens[n : n + 7])
    used = 0
    while len(values) < 7:
        token = rest.pop(0)
        used += 1
        if len(values) in (3, 4) and len(token) > 1:
            rest.insert(0, token[1:])
            token, used = token[0], used - 1
        values.append(float(token))
    return values, n + used


def _bezier(points: list[tuple[float, float]]) -> list[tuple[float, float]]:
    found = []
    for step in range(1, 13):
        t, left = step / 12, points
        while len(left) > 1:
            left = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in pairwise(left)]
        found += left
    return found


def _arc(start, end, rx: float, ry: float, large: bool, clockwise: bool) -> list:
    """An elliptical arc that is not turned, by the formulas in the SVG standard."""
    if start == end:
        return []
    x, y = (start[0] - end[0]) / 2, (start[1] - end[1]) / 2
    grow = math.sqrt(max(1.0, (x / rx) ** 2 + (y / ry) ** 2))
    rx, ry = rx * grow, ry * grow
    across = (rx * y) ** 2 + (ry * x) ** 2
    k = math.sqrt(max(0.0, (rx * ry) ** 2 - across) / across) * (-1 if large == clockwise else 1)
    cx, cy = k * rx * y / ry, -k * ry * x / rx
    first = math.atan2((y - cy) / ry, (x - cx) / rx)
    turn = math.atan2((-y - cy) / ry, (-x - cx) / rx) - first
    if clockwise and turn < 0:
        turn += 2 * math.pi
    elif not clockwise and turn > 0:
        turn -= 2 * math.pi
    cx, cy = cx + (start[0] + end[0]) / 2, cy + (start[1] + end[1]) / 2
    angles = (first + turn * step / 16 for step in range(1, 17))
    return [(cx + rx * math.cos(a), cy + ry * math.sin(a)) for a in angles]
