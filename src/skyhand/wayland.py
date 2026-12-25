"""Pictures of the screen straight from the Wayland compositor, which asks nobody.

A small client for ext-image-copy-capture-v1, on the wire: only a few of its messages
are needed, and so no library has to be found or packaged.
"""

import mmap
import os
import socket
import struct
import threading
import time
from collections.abc import Callable, Mapping
from contextlib import suppress
from pathlib import Path
from typing import NamedTuple

_COPY = "ext_image_copy_capture_manager_v1"
_SOURCES = "ext_output_image_capture_source_manager_v1"
_NEEDED = {"wl_shm", _COPY, _SOURCES}
# wl_shm formats of four bytes a pixel, the best first, by Pillow's names for their order.
_LAYOUTS = {1: "BGRX", 0: "BGRX", 0x34324258: "RGBX", 0x34324241: "RGBX"}
_MAX_SIDE = 16384  # pixels; anything larger is not a screen
_ATTEMPTS = 4  # at one picture, while outputs or sizes change
_DISPLAY = 1  # the object every connection begins with


class CaptureError(Exception):
    """No picture this time."""


class Unsupported(CaptureError):
    """This compositor cannot give us pictures at all."""


class _Retry(Exception):
    """The output or its size has changed."""


class Raw(NamedTuple):
    width: int
    height: int
    stride: int
    layout: str
    transform: int  # a wl_output.transform, which the contents already have
    data: mmap.mmap  # to be read only during the call that gets it


def socket_path(env: Mapping[str, str]) -> Path | None:
    name = env.get("WAYLAND_DISPLAY") or "wayland-0"
    if os.path.isabs(name):
        return Path(name)
    runtime = env.get("XDG_RUNTIME_DIR")
    return Path(runtime, name) if runtime else None


class Screen:
    """Takes pictures of the first output. For one thread, but for end()."""

    def __init__(self, path: Path | None, timeout: float = 2.0):
        self._path = path
        self._timeout = timeout
        self._lock = threading.Lock()
        self._ended = False
        self._wire: _Wire | None = None
        self.outputs = 0  # how many there were at the latest picture

    def grab[T](self, read: Callable[[Raw], T]) -> T:
        """Take a picture now, without the pointer, and return what `read` makes of it."""
        deadline = time.monotonic() + self._timeout
        try:
            wire = self._connected(deadline)
            for _ in range(_ATTEMPTS):
                with suppress(_Retry):
                    return wire.grab(read)
            raise CaptureError("the compositor gave no picture")
        except OSError as exc:
            self.close()
            raise CaptureError(type(exc).__name__) from None
        except CaptureError:
            self.close()  # whatever state it was in, the next one starts afresh
            raise
        finally:
            if self._wire:
                self.outputs = len(self._wire.outputs)

    def available(self) -> bool:
        """Whether grab() can work here. Takes no picture."""
        try:
            wire = self._connected(time.monotonic() + self._timeout)
            if wire.outputs:
                with suppress(_Retry):
                    wire.check_format()
        except Unsupported:
            return False
        except (OSError, CaptureError):
            # Of a compositor that has the protocol, a passing failure.
            return self._wire is not None
        finally:
            self.close()
        return True

    def end(self) -> None:
        """Interrupt a grab, from any thread, and allow no more."""
        with self._lock:
            self._ended = True
            if self._wire:
                self._wire.hang_up()

    def close(self) -> None:
        with self._lock:
            wire, self._wire = self._wire, None
        if wire:
            wire.close()

    def _connected(self, deadline: float) -> "_Wire":
        if wire := self._wire:
            wire.deadline = deadline
            wire.catch_up()
            return wire
        if self._path is None:
            raise Unsupported("no Wayland session")
        if self._ended:
            raise CaptureError("ended")
        wire = _Wire(deadline)
        try:
            wire.connect(self._path)
            with self._lock:
                if self._ended:
                    raise CaptureError("ended")
                self._wire = wire
            wire.begin()
        except BaseException:
            if self._wire is not wire:
                wire.close()
            raise
        return wire


class _Session:
    """What the compositor says about one capture session and its frame."""

    def __init__(self):
        self.size, self.formats = (0, 0), []
        self.described = self.stopped = self.ready = False
        self.failed = False
        self.transform = 0

    def on_session(self, opcode: int, body: bytes) -> None:
        match opcode:
            case 0:
                # A later batch of constraints replaces the one before.
                if self.described:
                    self.formats = []
                    self.described = False
                self.size = struct.unpack("=II", body)
            case 1:
                self.formats.append(*struct.unpack("=I", body))
            case 4:
                self.described = True
            case 5:
                self.stopped = True

    def on_frame(self, opcode: int, body: bytes) -> None:
        match opcode:
            case 0:
                (self.transform,) = struct.unpack("=I", body)
            case 3:
                self.ready = True
            case 4:
                self.failed = True


class _Wire:
    """One connection. Integers are in the machine's byte order; new ids are ours to choose."""

    def __init__(self, deadline: float):
        self.deadline = deadline
        self.outputs: dict[int, int] = {}  # the version of each, by its name in the registry
        self._socket = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM | socket.SOCK_CLOEXEC)
        self._received = b""
        self._top, self._free = _DISPLAY, []
        self._handlers: dict[int, Callable[[int, bytes], None]] = {_DISPLAY: self._on_display}
        self._globals: dict[str, int] = {}
        self._bound: dict[str, int] = {}
        self._sources: dict[int, tuple[int, int]] = {}  # output and source, by its name
        self._buffer: tuple[tuple, int, mmap.mmap] | None = None  # for which size and format

    def connect(self, path: Path) -> None:
        self._socket.settimeout(self._left())
        try:
            self._socket.connect(str(path))
        except (FileNotFoundError, ConnectionRefusedError):
            raise Unsupported("no compositor") from None

    def begin(self) -> None:
        self._registry = self._new(self._on_registry)
        self._send(_DISPLAY, 1, struct.pack("=I", self._registry))
        self._round_trip()
        if missing := _NEEDED - set(self._globals):
            raise Unsupported(f"no {min(missing)}")
        for interface in sorted(_NEEDED):
            self._bound[interface] = self._bind(self._globals[interface], interface, 1)

    def catch_up(self) -> None:
        """Learn what has happened since the last picture, such as an output that has gone."""
        self._receive(socket.MSG_DONTWAIT)

    def hang_up(self) -> None:
        with suppress(OSError):
            self._socket.shutdown(socket.SHUT_RDWR)

    def close(self) -> None:
        self._socket.close()
        if self._buffer:
            self._buffer[2].close()
            self._buffer = None

    def check_format(self) -> None:
        session, number = self._open_session()
        try:
            self._choose_format(session)
        finally:
            self._destroy(number, 1)

    def grab[T](self, read: Callable[[Raw], T]) -> T:
        # A new session each time: only its first picture is sure to come at once,
        # the next may wait until something on the screen changes.
        session, number = self._open_session()
        frame = None
        try:
            (width, height), shm_format = session.size, self._choose_format(session)
            buffer, area = self._buffer_for(width, height, shm_format)
            frame = self._new(session.on_frame)
            self._send(number, 0, struct.pack("=I", frame))
            self._send(frame, 1, struct.pack("=I", buffer))
            self._send(frame, 2, struct.pack("=iiii", 0, 0, width, height))
            self._send(frame, 3)
            while not session.ready:
                if session.failed or session.stopped:
                    raise _Retry
                self._receive()
        finally:
            if frame:
                self._destroy(frame, 0)
            self._destroy(number, 1)
        layout = _LAYOUTS[shm_format]
        return read(Raw(width, height, width * 4, layout, session.transform, area))

    def _open_session(self) -> tuple[_Session, int]:
        if not self.outputs:
            self._round_trip()  # one may have been plugged in
        if not self.outputs:
            raise CaptureError("no output")
        source = self._source(next(iter(self.outputs)))
        session = _Session()
        number = self._new(session.on_session)
        body = struct.pack("=III", number, source, 0)
        self._send(self._bound[_COPY], 0, body)  # the 0: do not paint the pointer
        while not session.described:
            if session.stopped:
                self._destroy(number, 1)
                raise _Retry
            self._receive()
        return session, number

    def _source(self, name: int) -> int:
        if name not in self._sources:
            output = self._bind(name, "wl_output", min(self.outputs[name], 3))
            source = self._new()
            self._send(self._bound[_SOURCES], 0, struct.pack("=II", source, output))
            self._sources[name] = output, source
        return self._sources[name][1]

    def _choose_format(self, session: _Session) -> int:
        if not all(0 < side <= _MAX_SIDE for side in session.size):
            raise CaptureError("not the size of a screen")
        for shm_format in _LAYOUTS:
            if shm_format in session.formats:
                return shm_format
        raise Unsupported("no format that we can read")

    def _buffer_for(self, width: int, height: int, shm_format: int) -> tuple[int, mmap.mmap]:
        wanted = width, height, shm_format
        if self._buffer and self._buffer[0] == wanted:
            return self._buffer[1:]
        if self._buffer:
            self._destroy(self._buffer[1], 0)
            self._buffer[2].close()
            self._buffer = None
        stride, size = width * 4, width * height * 4
        pool, buffer = self._new(), self._new()
        fd = os.memfd_create("skyhand-screen", os.MFD_CLOEXEC)
        try:
            os.ftruncate(fd, size)
            area = mmap.mmap(fd, size)
            self._buffer = wanted, buffer, area
            self._send(self._bound["wl_shm"], 0, struct.pack("=Ii", pool, size), fd)
        finally:
            os.close(fd)
        body = struct.pack("=IiiiiI", buffer, 0, width, height, stride, shm_format)
        self._send(pool, 0, body)
        self._destroy(pool, 1)
        return buffer, area

    def _bind(self, name: int, interface: str, version: int) -> int:
        number = self._new()
        text = interface.encode() + b"\0"
        text += bytes(-len(text) % 4)
        length = struct.pack("=II", name, len(interface) + 1)
        self._send(self._registry, 0, length + text + struct.pack("=II", version, number))
        return number

    def _on_display(self, opcode: int, body: bytes) -> None:
        if opcode == 0:
            _, code = struct.unpack_from("=II", body)
            raise Unsupported(f"protocol error {code}")
        if opcode == 1:  # an id that the compositor has let go of
            self._free += struct.unpack("=I", body)

    def _on_registry(self, opcode: int, body: bytes) -> None:
        name, *rest = struct.unpack_from("=II" if opcode == 0 else "=I", body)
        if opcode == 1:
            if self.outputs.pop(name, None) and name in self._sources:
                output, source = self._sources.pop(name)
                self._destroy(source, 0)
                self._handlers.pop(output, None)  # before version 3 it cannot be released
            return
        interface = body[8 : 8 + rest[0] - 1].decode()
        (version,) = struct.unpack("=I", body[-4:])
        if interface == "wl_output":
            self.outputs[name] = version
        else:
            self._globals[interface] = name

    def _round_trip(self) -> None:
        done = []
        self._send(_DISPLAY, 0, struct.pack("=I", self._new(lambda *_: done.append(True))))
        while not done:
            self._receive()

    def _new(self, handler: Callable[[int, bytes], None] = lambda *_: None) -> int:
        # The compositor keeps a table of them: each must be a free one or the next, and
        # must reach it in that order.
        if self._free:
            number = self._free.pop()
        else:
            self._top += 1
            number = self._top
        self._handlers[number] = handler
        return number

    def _destroy(self, number: int, opcode: int) -> None:
        self._handlers.pop(number, None)  # events may still be on their way
        self._send(number, opcode)

    def _left(self) -> float:
        left = self.deadline - time.monotonic()
        if left <= 0:
            raise CaptureError("the compositor does not answer")
        return left

    def _send(self, target: int, opcode: int, body: bytes = b"", fd: int | None = None) -> None:
        message = struct.pack("=II", target, (len(body) + 8) << 16 | opcode) + body
        self._socket.settimeout(self._left())
        if fd is not None:
            sent = socket.send_fds(self._socket, [message], [fd])
            message = message[sent:]
        self._socket.sendall(message)

    def _receive(self, flags: int = 0) -> None:
        """Wait for events, unless the flags say otherwise, and handle them."""
        self._socket.settimeout(0 if flags else self._left())
        try:
            data = self._socket.recv(65536, flags)
        except BlockingIOError:
            return
        if not data:
            raise CaptureError("the compositor hung up")
        self._received += data
        while len(self._received) >= 8:
            target, word = struct.unpack_from("=II", self._received)
            size = word >> 16
            if size < 8:
                raise CaptureError("not Wayland")
            if len(self._received) < size:
                return
            body, self._received = self._received[8:size], self._received[size:]
            if handler := self._handlers.get(target):
                handler(word & 0xFFFF, body)
