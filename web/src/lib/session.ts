/** One browser session: capture, the socket to skyhand, and playback. */

import { checkSurface, frameSize } from "./capture";
import { createEncoder, type FrameEncoder } from "./jpeg";
import { floatTo16k, rms } from "./pcm";
import { PcmPlayer } from "./playback";
import {
  AUDIO_TAG,
  type ClientMessage,
  FRAME_TAG,
  frame,
  parseEvent,
  type ServerEvent,
} from "./protocol";
import { type AppState, initialState, type LocalEvent, reduce } from "./store";

const FRAME_MS = 1050; // the server drops frames less than 1 s apart
// While armed the server takes the first frame after an action at once, so offer
// them often: with 40 ms audio chunks this is one every 120 ms. It still sends
// the model only 1 a second besides those.
const ARMED_FRAME_MS = 100;
const CAPTURE_FPS = 10; // how old the grabbed picture may be
const MAX_BUFFERED = 256 * 1024;
const MAX_MESSAGE = 1 << 20;
const RETRY_MS = [500, 1000, 2000, 4000, 8000]; // past the server's 15 s teardown
const TRY_LATER = 1013;
const TOKEN_KEY = "skyhand-token";
const FRAME_FAILURE_MS = 2000; // of nothing but failures before saying so

const NO_TOKEN = "Thiếu mã truy cập. Hãy mở đúng link skyhand in ra.";
const PICK_MONITOR = "Hãy chia sẻ toàn màn hình, không phải cửa sổ hay tab.";
const NO_FRAMES = "Không gửi được hình màn hình. Hãy kết thúc rồi bắt đầu lại.";
const CHECK_MONITOR =
  "Trình duyệt không cho biết bạn đang chia sẻ gì. Hãy chắc chắn đã chọn toàn màn hình.";

/** Move the token from the address bar to this tab's storage and return it. */
export function takeToken(): string {
  const hash = location.hash.slice(1);
  if (hash) {
    sessionStorage.setItem(TOKEN_KEY, hash);
    history.replaceState(history.state, "", location.pathname + location.search);
  }
  return sessionStorage.getItem(TOKEN_KEY) ?? "";
}

export interface Snapshot {
  state: AppState;
  screen: MediaStream | null;
}

/** Everything that dies with one session. */
class Run {
  dead = false;
  socket: WebSocket | null = null;
  accepted = false; // the server has spoken on the current socket
  player: PcmPlayer | null = null;
  level = 0; // of the microphone
  lastFrame = -Infinity;
  encoding = false;
  failingSince: number | null = null; // the first of the frame failures in a row
  private readonly cleanups: (() => void)[] = [];

  /** Run it on dispose, or at once if that has already happened. */
  defer(cleanup: () => void): void {
    if (this.dead) cleanup();
    else this.cleanups.push(cleanup);
  }

  /** Stop the stream's tracks on dispose. False if it arrived too late. */
  own(stream: MediaStream): boolean {
    this.defer(() => stream.getTracks().forEach((track) => track.stop()));
    return !this.dead;
  }

  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  /** Whether media may be sent: accepted, open and not backed up. */
  get writable(): boolean {
    const socket = this.socket;
    return (
      !this.dead &&
      this.accepted &&
      socket?.readyState === WebSocket.OPEN &&
      socket.bufferedAmount <= MAX_BUFFERED
    );
  }

  closeSocket(): void {
    const socket = this.socket;
    if (!socket) return;
    socket.onmessage = socket.onclose = null;
    socket.close(1000);
  }

  dispose(): void {
    if (this.dead) return;
    this.send({ type: "stop" });
    this.dead = true;
    this.closeSocket();
    for (const cleanup of this.cleanups.reverse()) cleanup();
  }
}

export class SkyhandClient {
  private snapshot: Snapshot = { state: initialState, screen: null };
  private readonly listeners = new Set<() => void>();
  private run: Run | null = null;

  constructor(private readonly encoderFactory: () => FrameEncoder = createEncoder) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => this.snapshot;

  /** Never rejects: problems end up in the state. */
  start = async (): Promise<void> => {
    const { phase } = this.snapshot.state;
    if (phase === "starting" || phase === "live") return;
    const token = takeToken();
    if (!token) return this.apply({ type: "failed", warning: NO_TOKEN });
    const run = (this.run = new Run());
    this.apply({ type: "starting" });
    try {
      await this.capture(run, token);
    } catch (error) {
      this.fail(run, describe(error));
    }
  };

  end = (): void => {
    if (this.run) this.finish(this.run, "");
  };

  arm = (): void => {
    if (this.run?.accepted && !this.snapshot.state.armed) this.run.send({ type: "arm" });
  };

  stop = (): void => {
    this.run?.send({ type: "stop" });
    this.apply({ type: "stop_clicked" });
  };

  confirm = (id: string, allow: boolean): void => {
    const open = this.snapshot.state.confirm;
    if (open?.id !== id) return;
    if (open.decision === "countdown") {
      if (!allow) this.stop(); // the server has its answer; only STOP cancels
      return;
    }
    if (!this.run?.send({ type: "confirm", id, allow })) return;
    this.apply(
      allow ? { type: "allow_clicked", id } : { type: "confirm_closed", id, allowed: false },
    );
  };

  micLevel = (): number => this.run?.level ?? 0;

  outLevel = (): number => this.run?.player?.level() ?? 0;

  private async capture(run: Run, token: string): Promise<void> {
    // Created while the click still counts as a user gesture.
    const audio = new AudioContext();
    run.defer(() => void audio.close().catch(() => {}));
    const player = (run.player = new PcmPlayer());
    run.defer(() => player.close());
    // A suspended context would silently stop both the microphone and the frames.
    const resume = () => {
      if (!run.dead && audio.state !== "running") audio.resume().catch(() => {});
    };
    audio.onstatechange = resume;
    resume();

    // Before the microphone: the screen picker needs the gesture too.
    const screen = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: CAPTURE_FPS, displaySurface: "monitor" },
    });
    if (!run.own(screen)) return;
    const track = screen.getVideoTracks()[0]!;
    const verdict = checkSurface(track.getSettings());
    if (verdict === "rejected") return this.fail(run, PICK_MONITOR);
    if (verdict === "unknown") this.apply({ type: "warning", warning: CHECK_MONITOR });
    track.addEventListener("ended", () => this.finish(run, "Đã ngừng chia sẻ màn hình."));

    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    if (!run.own(mic)) return;
    mic.getAudioTracks()[0]!.addEventListener("ended", () => this.finish(run, "Micro đã ngắt."));
    await audio.audioWorklet.addModule("/pcm-worklet.js");
    if (run.dead) return;

    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = screen;
    run.defer(() => (video.srcObject = null));
    video.play().catch(() => {});
    const encoder = this.encoderFactory();
    run.defer(() => encoder.close());

    const source = audio.createMediaStreamSource(mic);
    const worklet = new AudioWorkletNode(audio, "pcm-worklet");
    const mute = audio.createGain(); // the graph only runs if it reaches the output
    mute.gain.value = 0;
    source.connect(worklet).connect(mute).connect(audio.destination);
    worklet.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      run.level = rms(data);
      if (!run.writable) return;
      run.socket!.send(frame(AUDIO_TAG, floatTo16k(data, audio.sampleRate).buffer));
      this.sendFrame(run, video, encoder);
    };
    run.defer(() => {
      worklet.port.onmessage = null;
      worklet.port.postMessage("stop");
      source.disconnect();
      worklet.disconnect();
    });

    this.snapshot = { ...this.snapshot, screen };
    this.notify();
    this.connect(run, token, 0);
  }

  // One at a time, and that matters: the server knows a frame was grabbed after
  // an action only because the one before it arrived after that action.
  private sendFrame(run: Run, video: HTMLVideoElement, encoder: FrameEncoder): void {
    const now = performance.now();
    const interval = this.snapshot.state.armed ? ARMED_FRAME_MS : FRAME_MS;
    if (run.encoding || now - run.lastFrame < interval || !video.videoWidth) return;
    run.encoding = true;
    run.lastFrame = now;
    const [resizeWidth, resizeHeight] = frameSize(video.videoWidth, video.videoHeight);
    createImageBitmap(video, { resizeWidth, resizeHeight })
      .then(async (bitmap) => {
        if (run.dead) return bitmap.close();
        const jpeg = await encoder.encode(bitmap);
        if (run.writable && jpeg.byteLength < MAX_MESSAGE) {
          run.socket!.send(frame(FRAME_TAG, jpeg));
        }
        this.countFrame(run, true);
      })
      .catch(() => this.countFrame(run, false)) // there will be another frame
      .finally(() => (run.encoding = false));
  }

  /** Say so if the model has stopped seeing the screen. */
  private countFrame(run: Run, ok: boolean): void {
    if (run.dead) return;
    const now = performance.now();
    run.failingSince = ok ? null : (run.failingSince ?? now);
    if (run.failingSince !== null && now - run.failingSince >= FRAME_FAILURE_MS) {
      this.apply({ type: "warning", warning: NO_FRAMES });
    } else if (ok && this.snapshot.state.warning === NO_FRAMES) {
      this.apply({ type: "warning", warning: null });
    }
  }

  private connect(run: Run, token: string, attempt: number): void {
    const socket = new WebSocket(`ws://${location.host}/ws?token=${encodeURIComponent(token)}`);
    socket.binaryType = "arraybuffer";
    run.socket = socket;
    run.accepted = false; // the server also accepts a socket it is about to refuse
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      run.accepted = true;
      if (typeof data !== "string") return run.player?.push(data);
      const event = parseEvent(data);
      if (event) this.receive(run, event);
    };
    socket.onclose = ({ code }) => {
      const delay = code === TRY_LATER && !run.accepted ? RETRY_MS[attempt] : undefined;
      if (delay !== undefined) {
        const timer = setTimeout(() => this.connect(run, token, attempt + 1), delay);
        run.defer(() => clearTimeout(timer));
      } else if (code === TRY_LATER) {
        this.finish(run, "skyhand đang bận với một cửa sổ khác.");
      } else if (run.accepted) {
        this.finish(run, "Mất kết nối với skyhand.");
      } else {
        this.finish(run, "Không kết nối được. Hãy mở đúng link skyhand in ra.");
      }
    };
  }

  private receive(run: Run, event: ServerEvent): void {
    if (event.type === "interrupted") run.player?.flush();
    this.apply(event);
    // The server has given up on the model, so stop capturing for it.
    if (event.type === "status" && event.state === "error") this.finish(run, event.detail);
  }

  private finish(run: Run, detail: string): void {
    if (run !== this.run) return;
    this.release(run);
    this.apply({ type: "ended", detail });
  }

  private fail(run: Run, warning: string): void {
    if (run !== this.run) return;
    this.release(run);
    this.apply({ type: "failed", warning });
  }

  private release(run: Run): void {
    this.run = null;
    this.snapshot = { ...this.snapshot, screen: null };
    run.dispose();
  }

  private apply(event: ServerEvent | LocalEvent): void {
    this.snapshot = { ...this.snapshot, state: reduce(this.snapshot.state, event) };
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}

function describe(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return "Bạn chưa cho phép dùng micro hoặc chia sẻ màn hình.";
  if (name === "NotFoundError") return "Không tìm thấy micro.";
  return `Không bắt đầu được (${name || "lỗi không rõ"}).`;
}
