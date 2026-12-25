"""A Wayland compositor on a socket of its own, with just enough to capture outputs."""

import mmap
import os
import socket
import struct
import threading
from contextlib import suppress

XRGB, XBGR, XR30 = 1, 0x34324258, 0x30335258
MANAGER = "ext_image_copy_capture_manager_v1"
SOURCES = "ext_output_image_capture_source_manager_v1"


def _string(text: str) -> bytes:
    raw = text.encode() + b"\0"
    return struct.pack("=I", len(raw)) + raw.ljust(-len(raw) % 4 + len(raw), b"\0")


class FakeCompositor:
    """`paint(width, height, stride)` gives the bytes of a picture. Change the fields at will."""

    def __init__(self, path, size=(64, 32), formats=(XRGB,), outputs=1, paint=None):
        self.size, self.formats, self.transform = size, list(formats), 0
        self.paint = paint or (lambda width, height, stride: bytes(stride * height))
        self.globals = {1: "wl_shm", 2: MANAGER, 3: SOURCES}
        self.outputs = [10 + n for n in range(outputs)]
        self.answers = []  # for the next captures: "silent", "stopped", "error" or a reason
        self.before_capture = lambda: None
        self.refuses_sessions = False
        self.connections = self.sessions = self.destroyed = self.captures = 0
        self.options, self.captured, self.buffers, self.top_id = [], [], [], 0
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

    def _serve(self):
        while True:
            try:
                self._client, _ = self._listener.accept()
            except OSError:
                return
            self.connections += 1
            self._objects, self._fds, self._data = {1: "wl_display"}, [], b""
            self._states, self._areas, self._next = {}, [], 2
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
        body = struct.pack("=I", name) + _string(interface) + struct.pack("=I", 1)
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

    def _handle(self, target, kind, opcode, body):
        numbers = struct.unpack(f"={len(body) // 4}I", body)
        match kind, opcode:
            case "wl_display", 0:
                self._new(numbers[0], "callback")
                self._event(numbers[0], 0, struct.pack("=I", 0))
                self._delete(numbers[0])
            case "wl_display", 1:
                self._registry = numbers[0]
                self._new(numbers[0], "registry")
                for name, interface in self.globals.items():
                    self._announce(name, interface)
                for name in self.outputs:
                    self._announce(name, "wl_output")
            case "registry", 0:
                name = numbers[0]
                self._new(numbers[-1], self.globals.get(name, "wl_output"))
                self._states[numbers[-1]] = name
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
