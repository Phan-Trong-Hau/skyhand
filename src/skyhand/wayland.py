"""Pictures of the screen straight from the Wayland compositor, which asks nobody.

A small client for ext-image-copy-capture-v1, on the wire: only a few of its messages
are needed, and so no library has to be found or packaged.
"""

import functools
import mmap
import os
import socket
import struct
import threading
import time
from collections.abc import Callable, Mapping
from contextlib import suppress
from pathlib import Path
from typing import ClassVar, NamedTuple

COPY = "ext_image_copy_capture_manager_v1"
SOURCES = "ext_output_image_capture_source_manager_v1"
# wl_shm formats of four bytes a pixel, the best first, by Pillow's names for their order.
_LAYOUTS = {1: "BGRX", 0: "BGRX", 0x34324258: "RGBX", 0x34324241: "RGBX"}
_MAX_SIDE = 16384  # pixels; anything larger is not a screen
_ATTEMPTS = 4  # at one picture, while outputs or sizes change
_DISPLAY = 1  # the object every connection begins with


class CaptureError(Exception):
    """No picture this time."""


class Unsupported(CaptureError):
    """This compositor cannot give us pictures at all."""


class Missing(Unsupported):
    """The compositor has listed all that it offers, and what we need is not there."""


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
    """Takes pictures of one output at a time. For one thread, but for end()."""

    def __init__(self, path: Path | None, timeout: float = 2.0):
        self._path = path
        self._timeout = timeout
        self._lock = threading.Lock()
        self._ended = False
        self._wire: _Capture | None = None
        self.outputs = 0  # how many there were at the latest picture

    def grab[T](self, read: Callable[[Raw], T], output: str | None = None) -> T:
        """Take a picture now, without the pointer, and return what `read` makes of it.

        Of the output with that name, never of another; without a name, of the first.
        """
        deadline = time.monotonic() + self._timeout
        try:
            wire = self._connected(deadline)
            for _ in range(_ATTEMPTS):
                with suppress(_Retry):
                    return wire.grab(read, output)
            raise CaptureError("the compositor gave no picture")
        except CaptureError:
            self.close()  # whatever state it was in, the next one starts afresh
            raise
        except Exception as exc:  # noqa: BLE001 - what came may not even parse
            self.close()
            raise CaptureError(type(exc).__name__) from None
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
        except Exception:  # noqa: BLE001 - as in grab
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

    def _connected(self, deadline: float) -> "_Capture":
        if wire := self._wire:
            wire.deadline = deadline
            wire.catch_up()
            return wire
        if self._path is None:
            raise Unsupported("no Wayland session")
        if self._ended:
            raise CaptureError("ended")
        wire = _Capture(deadline)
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


def pack_text(text: str) -> bytes:
    raw = text.encode() + b"\0"
    return struct.pack("=I", len(raw)) + raw + bytes(-len(raw) % 4)


def read_text(body: bytes) -> str:
    (length,) = struct.unpack_from("=I", body)
    return body[4 : 4 + max(0, length - 1)].decode(errors="replace")


class Wire:
    """One connection. Integers are in the machine's byte order; new ids are ours to choose."""

    needed: ClassVar[dict[str, int]] = {}  # the globals to bind, in this order, and the versions

    def __init__(self, deadline: float):
        self.deadline = deadline
        self._socket = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM | socket.SOCK_CLOEXEC)
        self._received = b""
        self._top, self._free = _DISPLAY, []
        self._handlers: dict[int, Callable[[int, bytes], None]] = {_DISPLAY: self._on_display}
        self._globals: dict[str, tuple[int, int]] = {}  # name in the registry, and version
        self._bound: dict[str, int] = {}

    def connect(self, path: Path) -> None:
        self._socket.settimeout(self._left())
        try:
            self._socket.connect(str(path))
        except (FileNotFoundError, ConnectionRefusedError):
            raise Unsupported("no compositor") from None

    def begin(self) -> None:
        self._registry = self._new(self._on_registry)
        self._send(_DISPLAY, 1, struct.pack("=I", self._registry))
        self.round_trip()
        if missing := set(self.needed) - set(self._globals):
            raise Missing(f"no {min(missing)}")
        self._on_globals()
        for interface, version in self.needed.items():
            name, offered = self._globals[interface]
            self._bound[interface] = self._bind(name, interface, min(version, offered))

    def fileno(self) -> int:
        return self._socket.fileno()

    def catch_up(self) -> None:
        """Handle what has come since the last time, such as an output that has gone."""
        self._receive(socket.MSG_DONTWAIT)

    def hang_up(self) -> None:
        with suppress(OSError):
            self._socket.shutdown(socket.SHUT_RDWR)

    def close(self) -> None:
        self._socket.close()

    def _on_globals(self) -> None:
        """All of them are known, and none is bound yet."""

    def _bind(self, name: int, interface: str, version: int) -> int:
        number = self._new(functools.partial(self._on_event, interface))
        body = struct.pack("=I", name) + pack_text(interface) + struct.pack("=II", version, number)
        self._send(self._registry, 0, body)
        return number

    def _on_event(self, interface: str, opcode: int, body: bytes) -> None:
        """An event of one of the globals bound."""

    def _on_display(self, opcode: int, body: bytes) -> None:
        if opcode == 0:
            _, code = struct.unpack_from("=II", body)
            raise Unsupported(f"protocol error {code}")
        if opcode == 1:  # an id that the compositor has let go of
            self._free += struct.unpack("=I", body)

    def _on_registry(self, opcode: int, body: bytes) -> None:
        (name,) = struct.unpack_from("=I", body)
        if opcode == 1:
            self._on_global_gone(name)
        else:
            self._on_global(name, read_text(body[4:]), *struct.unpack("=I", body[-4:]))

    def _on_global(self, name: int, interface: str, version: int) -> None:
        self._globals[interface] = name, version

    def _on_global_gone(self, name: int) -> None:
        """Nothing that we bind goes, but for outputs."""

    def round_trip(self) -> None:
        """Handle everything that the compositor had to say by now."""
        done = []
        self.sync(lambda: done.append(True))
        while not done:
            self._receive()

    def sync(self, done: Callable[[], None]) -> None:
        """Have `done` called once everything that the compositor had to say has been handled."""
        self._send(_DISPLAY, 0, struct.pack("=I", self._new(lambda *_: done())))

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
            raise TimeoutError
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


class OutputWire(Wire):
    """A client that knows the outputs, and once they are bound their names, such as "eDP-1"."""

    def __init__(self, deadline: float):
        super().__init__(deadline)
        self.outputs: dict[int, int] = {}  # the version of each, by its name in the registry
        self.output_names: dict[int, str] = {}  # the compositor's, by the object
        self._output_objects: dict[int, int] = {}  # by the name in the registry

    def _bind_output(self, name: int) -> int:
        if name not in self._output_objects:
            number = self._bind(name, "wl_output", min(self.outputs[name], 4))
            self._output_objects[name] = number
            self._handlers[number] = functools.partial(self._on_output, number)
        return self._output_objects[name]

    def _find_output(self, wanted: str) -> int:
        """Its name in the registry; it is bound then."""
        numbers = [self._bind_output(name) for name in self.outputs]
        if any(number not in self.output_names for number in numbers):
            self.round_trip()
        for name, number in self._output_objects.items():
            if self.output_names.get(number) == wanted:
                return name
        raise CaptureError("no such output")

    def _on_output(self, number: int, opcode: int, body: bytes) -> None:
        if opcode == 4:
            self.output_names[number] = read_text(body)

    def _on_global(self, name: int, interface: str, version: int) -> None:
        if interface == "wl_output":
            self.outputs[name] = version
        else:
            super()._on_global(name, interface, version)

    def _on_global_gone(self, name: int) -> None:
        self.outputs.pop(name, None)
        if number := self._output_objects.pop(name, None):
            self._handlers.pop(number, None)  # before version 3 it cannot be released
            self.output_names.pop(number, None)


class _Capture(OutputWire):
    needed: ClassVar = {COPY: 1, SOURCES: 1, "wl_shm": 1}

    def __init__(self, deadline: float):
        super().__init__(deadline)
        self._sources: dict[int, int] = {}  # by the output's name in the registry
        self._buffer: tuple[tuple, int, mmap.mmap] | None = None  # for which size and format

    def close(self) -> None:
        super().close()
        if self._buffer:
            self._buffer[2].close()
            self._buffer = None

    def check_format(self) -> None:
        session, number = self._open_session()
        try:
            self._choose_format(session)
        finally:
            self._destroy(number, 1)

    def grab[T](self, read: Callable[[Raw], T], output: str | None) -> T:
        # A new session each time: only its first picture is sure to come at once,
        # the next may wait until something on the screen changes.
        session, number = self._open_session(output)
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

    def _open_session(self, output: str | None = None) -> tuple[_Session, int]:
        if not self.outputs:
            self.round_trip()  # one may have been plugged in
        if not self.outputs:
            raise CaptureError("no output")
        source = self._source(self._find_output(output) if output else next(iter(self.outputs)))
        session = _Session()
        number = self._new(session.on_session)
        body = struct.pack("=III", number, source, 0)
        self._send(self._bound[COPY], 0, body)  # the 0: do not paint the pointer
        while not session.described:
            if session.stopped:
                self._destroy(number, 1)
                raise _Retry
            self._receive()
        return session, number

    def _source(self, name: int) -> int:
        if name not in self._sources:
            output, source = self._bind_output(name), self._new()
            self._send(self._bound[SOURCES], 0, struct.pack("=II", source, output))
            self._sources[name] = source
        return self._sources[name]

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

    def _on_global_gone(self, name: int) -> None:
        super()._on_global_gone(name)
        if source := self._sources.pop(name, None):
            self._destroy(source, 0)
