"""A Wayland compositor on a socket of its own, with just enough to capture outputs."""

import mmap
import os
import socket
import struct
import threading
import time
from contextlib import suppress
from dataclasses import dataclass, field

XRGB, XBGR, XR30 = 1, 0x34324258, 0x30335258
MANAGER = "ext_image_copy_capture_manager_v1"
SOURCES = "ext_output_image_capture_source_manager_v1"

TOPLEVELS, INFO, WINDOW_MANAGER = (
    "ext_foreign_toplevel_list_v1",
    "zcosmic_toplevel_info_v1",
    "zcosmic_toplevel_manager_v1",
)
LAYERS = "zwlr_layer_shell_v1"
XDG_OUTPUTS = "zxdg_output_manager_v1"
MINIMISED, ACTIVE = 1, 2
_VERSIONS = {INFO: 3, "wl_compositor": 6, "wl_seat": 9, LAYERS: 4, "wl_output": 4, XDG_OUTPUTS: 3}


@dataclass
class FakeOutput:
    """As the compositor lays it out. What it captures has the compositor's one size."""

    name: str
    x: int = 0
    y: int = 0
    width: int = 1829  # 1920x1080 at 105 %
    height: int = 1029
    mode: tuple = (1920, 1080)

    def holds(self, x, y):
        return self.x <= x < self.x + self.width and self.y <= y < self.y + self.height


@dataclass(eq=False)
class FakeWindow:
    app: str
    title: str = "a title"
    states: set = field(default_factory=set)
    handle: int = 0  # the ids of the current client's
    cosmic: int = 0
    output: int = 10  # where it is


def _string(text: str) -> bytes:
    raw = text.encode() + b"\0"
    return struct.pack("=I", len(raw)) + raw.ljust(-len(raw) % 4 + len(raw), b"\0")


class FakeCompositor:
    """`paint(width, height, stride)` gives the bytes of a picture. Change the fields at will."""

    def __init__(self, path, size=(64, 32), formats=(XRGB,), outputs=1, paint=None):
        self.size, self.formats, self.transform = size, list(formats), 0
        self.paint = paint or (lambda width, height, stride: bytes(stride * height))
        self.globals = {1: "wl_shm", 2: MANAGER, 3: SOURCES, 4: "wl_seat", 5: TOPLEVELS}
        self.globals |= {6: INFO, 7: WINDOW_MANAGER, 8: "wl_compositor", 9: LAYERS}
        self.windows = []  # the one used last comes last
        self.asked = []  # of the window manager: (what, app)
        self.late = 0  # so many questions pass before it says which window is active
        self.obeys = {"activate", "minimise", "restore"}
        self.passes_focus = True  # to the window used before a minimised one
        self.layer = {}  # what the client says of its layer surface
        self.globals |= {90: XDG_OUTPUTS}
        self.outputs = [10 + n for n in range(outputs)]
        self.places = {10: FakeOutput("HDMI-A-1"), 11: FakeOutput("eDP-1", 0, 1028)}
        self.pointer = (900.0, 500.0)  # in the space that the outputs are laid out in
        self.active = 10  # the output onto which absolute motion is mapped
        self.cursor_sessions = 0  # open now
        self.answers = []  # for the next captures: "silent", "stopped", "error" or a reason
        self.before_capture = lambda: None
        self.refuses_sessions = False
        self.connections = self.sessions = self.destroyed = self.captures = 0
        self.options, self.captured, self.buffers, self.top_id = [], [], [], 0
        self.refuses_layers = self.refuses_registry = False
        self.busy = threading.Event()  # set to have it answer nothing
        self.gone = threading.Event()  # a client has left
        self._registry = None
        self._listener = socket.socket(socket.AF_UNIX)
        self._listener.bind(str(path))
        self._listener.listen()
        self._client = None
        self._thread = threading.Thread(target=self._serve, daemon=True)
        self._thread.start()

    def close(self):
        for sock in (self._listener, self._client):
            if sock:
                with suppress(OSError):
                    sock.shutdown(socket.SHUT_RDWR)
        self._thread.join(5)
        self._listener.close()

    def plug(self, name, place=None):
        if place:
            self.places[name] = place
        self.outputs.append(name)
        with suppress(OSError):  # the next connection will hear of it
            self._announce(name, "wl_output")

    def unplug(self, name):
        self.outputs.remove(name)
        self._event(self._registry, 1, struct.pack("=I", name))

    def rearrange(self, name, **place):
        """Move or resize an output."""
        output = self.places[name]
        for key, value in place.items():
            setattr(output, key, value)
        for number, (kind, its) in list(self._described.items()):
            if its == name and kind == "xdg_output":
                self._describe_xdg(number, name)

    def point(self, x, y):
        """What absolute motion does: x and y from 0 to 1 across the active output."""
        output = self.places[self.active]
        self.pointer = output.x + x * output.width, output.y + y * output.height

    def push(self, dx, dy):
        """What relative motion does, as in cosmic-comp: it stops at the end of the outputs."""
        x, y = self.pointer[0] + dx, self.pointer[1] + dy
        there = next((n for n in self.outputs if self.places[n].holds(x, y)), self.active)
        output = self.places[there]
        self.pointer = (
            min(max(x, output.x), output.x + output.width - 0.001),
            min(max(y, output.y), output.y + output.height - 0.001),
        )
        self.active = there

    def move_window(self, window, output):
        before, window.output = window.output, output
        if window.cosmic:
            for name, opcode in ((before, 5), (output, 4)):
                if name in self._bound:
                    self._event(window.cosmic, opcode, struct.pack("=I", self._bound[name]))
            self._event(self._info, 2)

    def hang_up(self):
        self._client.shutdown(socket.SHUT_RDWR)

    def open(self, window):
        self.windows.append(window)
        self._introduce(window)
        self._event(self._info, 2)

    def shut(self, window):
        self.windows.remove(window)
        self._event(window.handle, 0)
        self._event(self._info, 2)

    def focus(self, window):
        """Activate it, as the user would, or nothing."""
        for other in self.windows:
            if ACTIVE in other.states and other is not window:
                other.states.discard(ACTIVE)
                self._tell_states(other)
        if window:
            self.windows.remove(window)
            self.windows.append(window)
            window.states.add(ACTIVE)
            window.states.discard(MINIMISED)
            self._tell_states(window)
        self._event(self._info, 2)

    def rename(self, window, title):
        window.title = title
        self._event(window.handle, 2, _string(title))
        self._event(window.handle, 1)

    def press_button(self, state=1, button=0x110):
        self._event(self._pointer, 3, struct.pack("=IIII", 1, 0, button, state))

    def _introduce(self, window):
        window.handle, self._server_top = self._server_top, self._server_top + 1
        self._objects[window.handle] = "toplevel"
        self._states[window.handle] = window
        self._event(self._list, 0, struct.pack("=I", window.handle))
        self._event(window.handle, 4, _string("an identifier"))
        self._event(window.handle, 2, _string(window.title))
        self._event(window.handle, 3, _string(window.app))
        self._event(window.handle, 1)

    def _tell_states(self, window):
        if window.cosmic:
            states = struct.pack(f"={len(window.states)}I", *window.states)
            self._event(window.cosmic, 8, struct.pack("=I", len(states)) + states)

    def _enter_output(self, window):
        if window.output in self._bound:  # else it is never told, as in COSMIC
            self._event(window.cosmic, 4, struct.pack("=I", self._bound[window.output]))

    def _describe(self, number, name, version):
        output = self.places.get(name) or FakeOutput(f"DP-{name}", 5000 + 2000 * name)
        self.places[name] = output
        self._event(
            number,
            0,
            struct.pack("=iiiii", output.x, output.y, 0, 0, 0)
            + _string("maker")
            + _string("model")
            + struct.pack("=i", 0),
        )
        self._event(number, 1, struct.pack("=Iiii", 1, *output.mode, 60000))
        self._event(number, 1, struct.pack("=Iiii", 2, 640, 480, 60000))  # it has this one too
        if version >= 4:
            self._event(number, 4, _string(output.name))
        if version >= 2:
            self._event(number, 2)

    def _describe_xdg(self, number, name):
        output = self.places[name]
        self._event(number, 0, struct.pack("=ii", output.x, output.y))
        self._event(number, 1, struct.pack("=ii", output.width, output.height))
        self._event(self._bound[name], 2)

    def _show_cursor(self, session, name):
        """As cosmic-comp: a new session hears at once of a pointer that is there."""
        self.cursor_sessions += 1
        output, (x, y) = self.places[name], map(round, self.pointer)
        if output.holds(x, y):
            across = (x - output.x) * output.mode[0] // output.width
            down = (y - output.y) * output.mode[1] // output.height
            self._event(session, 0)
            self._event(session, 3, struct.pack("=ii", 0, 0))
            self._event(session, 2, struct.pack("=ii", across, down))

    def _manage(self, what, window):
        self.asked.append((what, window.app))
        if what not in self.obeys:
            return
        if what == "activate":
            self.focus(window)
        elif what == "restore":
            window.states.discard(MINIMISED)
            self._tell_states(window)
        else:
            was_active = ACTIVE in window.states
            window.states = {MINIMISED}
            self._tell_states(window)
            rest = [w for w in self.windows if MINIMISED not in w.states]
            if was_active and self.passes_focus and rest:
                self.focus(rest[-1])
            self._event(self._info, 2)

    def _serve(self):
        while True:
            try:
                self._client, _ = self._listener.accept()
            except OSError:
                return
            self.connections += 1
            self._objects, self._fds, self._data = {1: "wl_display"}, [], b""
            self._states, self._areas, self._next = {}, [], 2
            self._server_top = 0xFF000000
            self._bound, self._described = {}, {}
            for window in self.windows:
                window.cosmic = 0
            with suppress(OSError), self._client:
                self._talk()
            for area in self._areas:
                area.close()
            self.gone.set()

    def _talk(self):
        while True:
            data, fds, _, _ = socket.recv_fds(self._client, 65536, 8)
            if not data:
                return
            while self.busy.is_set():
                time.sleep(0.005)
            self._fds += fds
            self._data += data
            while len(self._data) >= 8:
                target, word = struct.unpack_from("=II", self._data)
                if len(self._data) < word >> 16:
                    break
                body, self._data = self._data[8 : word >> 16], self._data[word >> 16 :]
                self._handle(target, self._objects[target], word & 0xFFFF, body)

    def _event(self, target, opcode, body=b""):
        self._client.sendall(struct.pack("=II", target, (len(body) + 8) << 16 | opcode) + body)

    def _announce(self, name, interface):
        body = struct.pack("=I", name) + _string(interface)
        body += struct.pack("=I", _VERSIONS.get(interface, 1))
        self._event(self._registry, 0, body)

    def _new(self, number, kind):
        if number in self._objects or number > self._next:
            self._refuse(1, 0, f"Invalid new_id: {number}.")
        self._next = max(self._next, number + 1)
        self._objects[number] = kind
        self.top_id = max(self.top_id, number)

    def _refuse(self, target, code, text):
        self._event(1, 0, struct.pack("=II", target, code) + _string(text))
        raise ConnectionError(text)

    def _delete(self, number):
        del self._objects[number]
        self._event(1, 1, struct.pack("=I", number))

    def _constraints(self, session):
        self._event(session, 0, struct.pack("=II", *self.size))
        for shm_format in self.formats:
            self._event(session, 1, struct.pack("=I", shm_format))
        self._event(session, 2, struct.pack("=IQ", 8, 7))  # a device, for dma-bufs
        self._event(session, 3, struct.pack("=IIQ", XRGB, 8, 0))
        self._event(session, 4)

    def _be_late(self):
        if self.late and self.windows and self.windows[0].cosmic:
            self.late -= 1
            if not self.late:
                for window in self.windows:
                    self._tell_states(window)
                    self._enter_output(window)
                self._event(self._info, 2)

    def _on_bound(self, interface, number):
        if interface == INFO:
            self._info = number
        elif interface == TOPLEVELS:
            self._list = number
            for window in self.windows:
                self._introduce(window)

    def _handle_window(self, target, kind, opcode, numbers):
        match kind, opcode:
            case "zcosmic_toplevel_info_v1", 1:
                self._new(numbers[0], "cosmic")
                window = self._states[numbers[0]] = self._states[numbers[1]]
                window.cosmic = numbers[0]
                if not self.late:
                    self._tell_states(window)
                    self._enter_output(window)
                    self._event(target, 2)
            case "zcosmic_toplevel_manager_v1", 2:
                assert self._objects[numbers[1]] == "wl_seat"
                self._manage("activate", self._states[numbers[0]])
            case "zcosmic_toplevel_manager_v1", 5:
                self._manage("minimise", self._states[numbers[0]])
            case "zcosmic_toplevel_manager_v1", 6:
                self._manage("restore", self._states[numbers[0]])
            case "toplevel", 0:
                del self._objects[target]  # the compositor's own id: no delete_id
            case "cosmic", 0:
                self._delete(target)
            case _:
                return False
        return True

    def _handle_layer(self, target, kind, opcode, numbers):
        match kind, opcode:
            case "wl_seat", 0:
                self._new(numbers[0], "pointer")
                self._pointer = numbers[0]
            case "wl_compositor", 0:
                self._new(numbers[0], "surface")
                self._surface = numbers[0]
            case "surface", 1:
                self.layer["buffer"] = self._states.get(numbers[0])
            case "surface", 6 if "configured" not in self.layer:
                self.layer["configured"] = False
                self._event(self._layer, 0, struct.pack("=III", 5, 0, 0))
            case "surface", 6:
                assert self.layer["configured"], "a commit before ack_configure"
                self.layer["shown"] = self.layer["buffer"] is not None
            case "surface", (2 | 8 | 9):
                pass
            case "zwlr_layer_shell_v1", 0:
                if self.refuses_layers:
                    self._refuse(target, 1, "no")
                self._new(numbers[0], "layer")
                assert numbers[1] == self._surface
                self._layer, self.layer = numbers[0], {"layer": numbers[3]}
                self.layer["output"] = self._states.get(numbers[2])
            case "layer", 6:
                assert numbers == (5,)
                self.layer["configured"] = True
            case "layer", (0 | 1 | 2 | 3 | 4):
                names = ("size", "anchor", "zone", "margin", "keyboard")
                self.layer[names[opcode]] = numbers
            case ("surface", 0) | ("layer", 7) | ("pointer", 1):
                self.layer["shown"] = False
                self._delete(target)
            case _:
                return False
        return True

    def _handle(self, target, kind, opcode, body):
        numbers = struct.unpack(f"={len(body) // 4}I", body)
        match kind, opcode:
            case "wl_display", 0:
                self._new(numbers[0], "callback")
                self._event(numbers[0], 0, struct.pack("=I", 0))
                self._delete(numbers[0])
                self._be_late()
            case "wl_display", 1:
                self._registry = numbers[0]
                if self.refuses_registry:
                    self._refuse(1, 1, "no")
                self._new(numbers[0], "registry")
                for name, interface in self.globals.items():
                    self._announce(name, interface)
                for name in self.outputs:
                    self._announce(name, "wl_output")
            case "registry", 0:
                name = numbers[0]
                self._new(numbers[-1], self.globals.get(name, "wl_output"))
                self._states[numbers[-1]] = name
                if self._objects[numbers[-1]] == "wl_output":
                    self._bound[name] = numbers[-1]
                    self._describe(numbers[-1], name, numbers[-2])
                self._on_bound(self._objects[numbers[-1]], numbers[-1])
            case "wl_shm", 0:
                assert len(self._fds) == 1
                fd = self._fds.pop()
                self._new(numbers[0], "pool")
                self._areas.append(mmap.mmap(fd, numbers[1]))
                self._states[numbers[0]] = self._areas[-1]
                os.close(fd)
            case "pool", 0:
                self._new(numbers[0], "buffer")
                self._states[numbers[0]] = (self._states[target], *numbers[1:])
                self.buffers.append(numbers[2:])
            case (("pool" | "buffer" | "source" | "wl_output"), _):
                self._delete(target)
            case "ext_output_image_capture_source_manager_v1", 0:
                self._new(numbers[0], "source")
                self._states[numbers[0]] = self._states[numbers[1]]
            case "ext_image_copy_capture_manager_v1", 0:
                if self.refuses_sessions:
                    self._refuse(target, 1, "no")
                self._new(numbers[0], "session")
                self._states[numbers[0]] = self._states[numbers[1]]
                self.options.append(numbers[2])
                self.sessions += 1
                self._constraints(numbers[0])
            case "ext_image_copy_capture_manager_v1", 1:
                assert self._objects[numbers[2]] == "pointer"
                self._new(numbers[0], "cursor session")
                self._show_cursor(numbers[0], self._states[numbers[1]])
            case "cursor session", 0:
                self.cursor_sessions -= 1
                self._delete(target)
            case "zxdg_output_manager_v1", 1:
                self._new(numbers[0], "xdg_output")
                name = self._states[numbers[1]]
                self._described[numbers[0]] = "xdg_output", name
                self._describe_xdg(numbers[0], name)
            case "xdg_output", 0:
                self._described.pop(target, None)
                self._delete(target)
            case "session", 0:
                self._new(numbers[0], "frame")
                self._states[numbers[0]] = [target, None, False]
            case "session", 1:
                self.destroyed += 1
                self._delete(target)
            case "frame", 0:
                self._delete(target)
            case "frame", 1:
                self._states[target][1] = self._states[numbers[0]]
            case "frame", 2:
                self._states[target][2] = numbers == (0, 0, *self.size)
            case "frame", 3:
                self._capture(target)
            case _ if self._handle_window(target, kind, opcode, numbers):
                pass
            case _ if self._handle_layer(target, kind, opcode, numbers):
                pass
            case _:
                raise AssertionError(f"unexpected request {kind}.{opcode}")

    def _capture(self, frame):
        self.before_capture()
        session, buffer, damaged = self._states[frame]
        assert buffer and damaged, "no buffer, or not damaged as a whole"
        area, offset, width, height, stride, _ = buffer
        self.captures += 1
        answer = self.answers.pop(0) if self.answers else None
        if answer == "silent":
            return
        if answer == "error":
            self._refuse(frame, 3, "already captured")
        elif answer == "stopped":
            self._event(session, 5)
            self._event(frame, 4, struct.pack("=I", 2))
        elif answer is not None:
            self._event(frame, 4, struct.pack("=I", answer))
        elif (width, height) != self.size:
            self._event(frame, 4, struct.pack("=I", 1))
        else:
            picture = self.paint(width, height, stride)
            area[offset : offset + len(picture)] = picture
            self.captured.append(self._states[session])
            self._event(frame, 0, struct.pack("=I", self.transform))
            self._event(frame, 1, struct.pack("=iiii", 0, 0, width, height))
            self._event(frame, 2, struct.pack("=III", 0, 1, 2))
            self._event(frame, 3)
