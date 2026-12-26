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
CLIPBOARD = "ext_data_control_manager_v1"
MINIMISED, ACTIVE = 1, 2
_VERSIONS = {INFO: 3, "wl_compositor": 6, "wl_seat": 9, LAYERS: 4}


@dataclass(eq=False)
class FakeWindow:
    app: str
    title: str = "a title"
    states: set = field(default_factory=set)
    handle: int = 0  # the ids of the current client's
    cosmic: int = 0


def _string(text: str) -> bytes:
    raw = text.encode() + b"\0"
    return struct.pack("=I", len(raw)) + raw.ljust(-len(raw) % 4 + len(raw), b"\0")


class FakeCompositor:
    """`paint(width, height, stride)` gives the bytes of a picture. Change the fields at will."""

    def __init__(self, path, size=(64, 32), formats=(XRGB,), outputs=1, paint=None):
        self.size, self.formats, self.transform = size, list(formats), 0
        self.paint = paint or (lambda width, height, stride: bytes(stride * height))
        self.globals = {1: "wl_shm", 2: MANAGER, 3: SOURCES, 4: "wl_seat", 5: TOPLEVELS}
        self.globals |= {6: INFO, 7: WINDOW_MANAGER, 8: "wl_compositor", 9: LAYERS, 10: CLIPBOARD}
        self.copied = {}  # what an application has on the clipboard, by type
        self.source = None  # or the client's own source, which then is there instead
        self.hangs = False  # that application does not answer
        self.reads = 0  # how often its text was asked for
        self._device = None
        self.windows = []  # the one used last comes last
        self.asked = []  # of the window manager: (what, app)
        self.late = 0  # so many questions pass before it says which window is active
        self.obeys = {"activate", "minimise", "restore"}
        self.passes_focus = True  # to the window used before a minimised one
        self.layer = {}  # what the client says of its layer surface
        self.outputs = [10 + n for n in range(outputs)]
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

    def plug(self, name):
        self.outputs.append(name)
        with suppress(OSError):  # the next connection will hear of it
            self._announce(name, "wl_output")

    def unplug(self, name):
        self.outputs.remove(name)
        self._event(self._registry, 1, struct.pack("=I", name))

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

    def copy(self, copied):
        """As an application that the user copies something in."""
        self.copied, source, self.source = copied, self.source, None
        with suppress(OSError):  # the client may just have gone
            if source:
                self._event(source, 1)
            if self._device:
                self._offer(copied)

    def paste(self, kind="text/plain;charset=utf-8"):
        """What an application gets that asks for the clipboard."""
        if not self.source:
            return self.copied.get(kind)
        ours, theirs = os.pipe()
        self._event(self.source, 0, _string(kind), theirs)
        os.close(theirs)
        with open(ours, "rb") as file:
            return file.read()

    def _offer(self, kinds):
        number, self._server_top = self._server_top, self._server_top + 1
        if kinds:
            self._objects[number] = "offer"
            self._event(self._device, 0, struct.pack("=I", number))
            for kind in kinds:
                self._event(number, 0, _string(kind))
        self._event(self._device, 1, struct.pack("=I", number if kinds else 0))

    def _handle_clipboard(self, target, kind, opcode, numbers, body):
        match kind, opcode:
            case "ext_data_control_manager_v1", 0:
                self._new(numbers[0], "clipboard source")
                self._states[numbers[0]] = []
            case "ext_data_control_manager_v1", 1:
                self._new(numbers[0], "clipboard")
                assert self._objects[numbers[1]] == "wl_seat"
                self._device = numbers[0]
                self._offer(self.copied)
            case "clipboard source", 0:
                self._states[target].append(body[4 : 3 + numbers[0]].decode())
            case "clipboard source", 1:
                self._delete(target)
            case "clipboard", 0:
                if self.source:
                    self._event(self.source, 1)
                self.source = numbers[0]
                self._offer(self._states[self.source])
            case "offer", 0:
                fd = self._fds.pop()
                self.reads += 1
                if self.hangs:
                    self._hung = fd
                    return True
                os.write(fd, self.copied[body[4 : 3 + numbers[0]].decode()])
                os.close(fd)
            case "offer", 1:
                del self._objects[target]
            case _:
                return False
        return True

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
            self._device = None
            for window in self.windows:
                window.cosmic = 0
            with suppress(OSError), self._client:
                self._talk()
            self._device = None
            if self.source:  # it goes with its client
                self.source, self.copied = None, {}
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

    def _event(self, target, opcode, body=b"", fd=None):
        message = struct.pack("=II", target, (len(body) + 8) << 16 | opcode) + body
        if fd is None:
            self._client.sendall(message)
        else:
            socket.send_fds(self._client, [message], [fd])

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
            case _ if self._handle_clipboard(target, kind, opcode, numbers, body):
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
