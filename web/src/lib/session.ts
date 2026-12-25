/** One browser session: capture, the socket to skyhand, and playback. */

import { checkSurface, frameSize, manyMonitors, onMonitorChange, readServed } from "./capture";
import { createEncoder, type EncodedFrame, type FrameEncoder } from "./jpeg";
import { readKeyState } from "./key";
import { type Level, readLevel, writeLevel } from "./level";
import { floatTo16k, rms } from "./pcm";
import { PcmPlayer } from "./playback";
import {
  AUDIO_TAG,
  type ClientMessage,
  FRAME_TAG,
  frame,
  LOOK_TAG,
  messageText,
  OVERVIEW_TAG,
  parseEvent,
  type ServerEvent,
  type StopBy,
} from "./protocol";
import { type AppState, initialState, type LocalEvent, reduce } from "./store";
import { takeToken } from "./token";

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
// Sent after the microphone goes off: the model takes speech to be over only
// when it hears silence.
const SILENT_CHUNKS = 25; // 1 s
// The server asks about its newest frame, which is at most a few behind ours.
const KEPT_FRAMES = 8;
const FRAME_FAILURE_MS = 2000; // of nothing but failures before saying so

// The app has no link to open, only its window; from source there is only the link.
const REOPEN = "Hãy đóng rồi mở lại cửa sổ ứng dụng, hoặc mở đúng link skyhand in ra.";
export const NO_TOKEN = `Thiếu mã truy cập. ${REOPEN}`;
const PICK_MONITOR = "Hãy chia sẻ toàn màn hình, không phải cửa sổ hay tab.";
const NO_FRAMES = "Không gửi được hình màn hình. Hãy kết thúc rồi bắt đầu lại.";
const SPEAKER_REFUSED = "Chưa đổi được loa: skyhand đang thao tác. Đợi vài giây rồi bấm lại.";
const MIC_REFUSED = "Chưa đổi được micro: skyhand đang thao tác. Đợi vài giây rồi bấm lại.";
const MANY_MONITORS =
  "Không bật điều khiển: máy có nhiều màn hình, nên có thể bấm nhầm sang màn hình khác. Hãy tắt bớt, chỉ để một màn hình.";
const NO_SESSION = "Chưa gửi: chưa có phiên nào đang chạy.";
const CHECK_MONITOR =
  "Trình duyệt không cho biết bạn đang chia sẻ gì. Hãy chắc chắn đã chọn toàn màn hình.";

/**
 * In the app the server captures the screen, if the desktop lets it. Otherwise the page
 * does, and goes on between sessions, as every capture starts with a question from the
 * desktop; a browser tab shows its own bar meanwhile.
 */
const isApp = () => /\bElectron\//.test(navigator.userAgent);

/** A captured screen. The video plays on between sessions, so its picture is never old. */
interface Shared {
  stream: MediaStream;
  track: MediaStreamTrack;
  video: HTMLVideoElement;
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
  audio: AudioContext | null = null; // of the capture
  worklet: AudioWorkletNode | null = null;
  mic: MediaStream | null = null;
  source: MediaStreamAudioSourceNode | null = null; // of the microphone
  served = false; // the server captures the screen
  many = false; // and says that there is more than one
  stops: number | null = null; // the server's count when the user pressed Start
  armedOnce = false; // control was turned on by itself, or may no longer be
  asking: symbol | null = null; // the request for a microphone still open
  silence = 0; // chunks of it left to send
  level = 0; // of the microphone
  lastFrame = -Infinity;
  encoding = false;
  sent = 0; // frames, on the current connection
  readonly frames = new Map<number, ArrayBuffer>(); // the last of them, by number
  failingSince: number | null = null; // the first of the frame failures in a row
  private readonly cleanups: (() => void)[] = [];

  /** Run it on dispose, or at once if that has already happened. */
  defer(cleanup: () => void): void {
    if (this.dead) cleanup();
    else this.cleanups.push(cleanup);
  }

  /** Let go of the microphone, or of the request for one. */
  closeMic(): void {
    this.asking = null;
    this.source?.disconnect();
    if (this.mic) stopTracks(this.mic);
    this.mic = this.source = null;
    this.level = 0;
  }

  send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  sendFrame({ jpeg, overview }: EncodedFrame): void {
    this.socket!.send(frame(OVERVIEW_TAG, overview));
    this.socket!.send(frame(FRAME_TAG, jpeg));
    this.frames.set(++this.sent, jpeg);
    this.frames.delete(this.sent - KEPT_FRAMES);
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
  private shared: Shared | null = null; // kept for the next session

  constructor(
    private readonly encoderFactory: () => FrameEncoder = createEncoder,
    private readonly inApp: () => boolean = isApp,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): Snapshot => this.snapshot;

  /** Never rejects: problems end up in the state. */
  start = async ({ mic }: { mic: boolean } = { mic: true }): Promise<void> => {
    const running = () => ["starting", "live"].includes(this.snapshot.state.phase);
    if (running()) return;
    const token = takeToken();
    if (!token) return this.apply({ type: "failed", warning: NO_TOKEN });
    if (this.snapshot.state.hasKey === false) {
      await this.loadKey(); // it may have been added since
      if (running()) return;
      if (!this.snapshot.state.hasKey) return this.apply({ type: "key_wanted" });
    }
    const run = (this.run = new Run());
    this.apply({ type: "starting", mic });
    try {
      await this.capture(run, token, mic);
    } catch (error) {
      this.fail(run, describe(error));
    }
  };

  end = (): void => {
    if (this.run) this.finish(this.run, "");
  };

  /** Let go of the screen, which ends the session too. */
  stopSharing = (): void => {
    this.end();
    this.unshare();
  };

  /** Learn the level that holds. */
  loadLevel = async (): Promise<void> => {
    const answer = await readLevel();
    if (answer) this.apply({ type: "level", level: answer.level });
  };

  /** Learn whether there is an API key. */
  loadKey = async (): Promise<void> => {
    const answer = await readKeyState();
    if (answer) this.apply({ type: "has_key", on: answer.set });
  };

  /** Learn whether the server captures the screen. A browser asks for it itself. */
  loadServed = async (): Promise<boolean | null> => {
    const served = this.inApp() ? await readServed() : false;
    if (served !== null) this.apply({ type: "served", on: served });
    return served;
  };

  /** Ask for a level. The server judges whether it was the user who raised it. */
  setLevel = async (wanted: Level): Promise<void> => {
    const { level, problem } = await writeLevel(wanted);
    if (level) this.apply({ type: "level", level });
    this.apply({ type: "level_problem", problem: problem ?? null });
  };

  /** Control off while the user chooses a level, and on again unless it was stopped. */
  pause = (): void => {
    if (this.run?.send({ type: "pause" })) this.apply({ type: "stop_clicked" });
  };

  resume = (): void => {
    this.run?.send({ type: "resume" });
  };

  arm = (): void => this.turnOn({ type: "arm" });

  private turnOn(message: ClientMessage): void {
    if (!this.run?.accepted || this.snapshot.state.armed) return;
    const refused = manyMonitors() || this.run.many;
    this.apply({ type: "arm_checked", problem: refused ? MANY_MONITORS : null });
    if (!refused) this.run.send(message);
  }

  private monitorsChanged(): void {
    if (!manyMonitors() && !this.run?.many) return;
    if (this.snapshot.state.armed) this.apply({ type: "arm_checked", problem: MANY_MONITORS });
    this.stop("monitor"); // in any case: an arm may be on its way
  }

  stop = (by: StopBy = "button"): void => {
    if (this.run) this.run.armedOnce = true;
    this.run?.send({ type: "stop", by });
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

  /** False if it was not sent. Whether the server took it shows in the state. */
  sendText = (draft: string): boolean => {
    const text = messageText(draft);
    if (text === null || this.snapshot.state.typed?.state === "sending") return false;
    if (!this.run?.accepted || !this.run.send({ type: "text", text })) {
      this.apply({ type: "not_sent", reason: NO_SESSION });
      return false;
    }
    this.apply({ type: "sending", text });
    return true;
  };

  /** The model can press the switch too, so the server is asked who did. */
  setMic = (on: boolean): void => {
    if (this.run?.worklet) this.run.send({ type: "mic", on });
  };

  private changeMic(run: Run, on: boolean, allowed: boolean): void {
    if (!allowed) {
      this.apply({ type: "mic", on: this.snapshot.state.mic, problem: MIC_REFUSED });
    } else if (on) {
      if (!run.mic && !run.asking) void this.openMic(run);
    } else {
      run.closeMic();
      this.apply({ type: "mic", on: false });
    }
  }

  /** As for the microphone, but without a session no model can press it. */
  setSpeaker = (on: boolean): void => {
    if (this.snapshot.state.phase === "live") this.run?.send({ type: "speaker", on });
    else this.changeSpeaker(on, true);
  };

  private changeSpeaker(on: boolean, allowed: boolean): void {
    if (!allowed) {
      this.apply({ type: "speaker", on: this.snapshot.state.speaker, problem: SPEAKER_REFUSED });
      return;
    }
    this.run?.player?.mute(!on);
    this.apply({ type: "speaker", on });
  }

  micLevel = (): number => this.run?.level ?? 0;

  outLevel = (): number => this.run?.player?.level() ?? 0;

  private async capture(run: Run, token: string, useMic: boolean): Promise<void> {
    // Created while the click still counts as a user gesture.
    const audio = (run.audio = new AudioContext());
    run.defer(() => void audio.close().catch(() => {}));
    const player = (run.player = new PcmPlayer());
    run.defer(() => player.close());
    player.mute(!this.snapshot.state.speaker);
    // A suspended context would silently stop both the microphone and the frames.
    const resume = () => {
      if (!run.dead && audio.state !== "running") audio.resume().catch(() => {});
    };
    audio.onstatechange = resume;
    resume();

    // Any STOP from here on, even before there is a connection, keeps control off.
    const begun = readLevel();
    const served = this.inApp() ? await this.loadServed() : false;
    if (run.dead) return;
    // Not by the page instead: that would ask, where the user was told that nothing does.
    if (served === null) return this.fail(run, `Không kết nối được. ${REOPEN}`);
    run.served = served;
    if (served) this.unshare();
    // Before the microphone: the screen picker needs the gesture too.
    const shared = served ? null : await this.share(run);
    if (!served && !shared) return;

    run.defer(onMonitorChange(() => this.monitorsChanged()));

    run.defer(() => run.closeMic());
    if (useMic) await this.openMic(run);
    if (run.dead) return;
    await audio.audioWorklet.addModule("/pcm-worklet.js");
    if (run.dead) return;

    const encoder = this.encoderFactory();
    run.defer(() => encoder.close());

    // It runs without a microphone too, as it also paces the frames.
    const worklet = (run.worklet = new AudioWorkletNode(audio, "pcm-worklet"));
    const mute = audio.createGain(); // the graph only runs if it reaches the output
    mute.gain.value = 0;
    worklet.connect(mute).connect(audio.destination);
    this.listen(run);
    worklet.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      run.level = run.mic ? rms(data) : 0;
      if (run.mic) run.silence = SILENT_CHUNKS;
      if (!run.writable) return;
      if (run.mic || run.silence > 0) {
        if (!run.mic) {
          run.silence--;
          data.fill(0);
        }
        run.socket!.send(frame(AUDIO_TAG, floatTo16k(data, audio.sampleRate).buffer));
      }
      if (shared) this.sendFrame(run, shared, encoder);
      else if (this.frameIsDue(run)) run.socket!.send(frame(LOOK_TAG, new ArrayBuffer(0)));
    };
    run.defer(() => {
      worklet.port.onmessage = null;
      worklet.port.postMessage("stop");
      worklet.disconnect();
    });

    run.stops = (await begun)?.stops ?? null;
    await this.loadLevel(); // another page may have changed it
    if (run.dead) return;
    this.snapshot = { ...this.snapshot, screen: shared?.stream ?? null };
    this.notify();
    this.connect(run, token, 0);
  }

  /** The screen still captured, or a new capture. Null if the session is over. */
  private async share(run: Run): Promise<Shared | null> {
    if (this.shared) return this.shared;
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: CAPTURE_FPS, displaySurface: "monitor" },
    });
    if (run.dead) {
      stopTracks(stream);
      return null;
    }
    const track = stream.getVideoTracks()[0]!;
    const verdict = checkSurface(track.getSettings());
    if (verdict === "rejected") {
      stopTracks(stream);
      this.fail(run, PICK_MONITOR);
      return null;
    }
    if (verdict === "unknown") this.apply({ type: "warning", warning: CHECK_MONITOR });
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    video.play().catch(() => {});
    const shared = (this.shared = { stream, track, video });
    track.addEventListener("ended", () => {
      if (this.shared !== shared) return;
      if (this.run) this.finish(this.run, "Đã ngừng chia sẻ màn hình.");
      this.unshare();
    });
    this.apply({ type: "sharing", on: true });
    return shared;
  }

  private unshare(): void {
    if (!this.shared) return;
    const { stream, video } = this.shared;
    this.shared = null;
    stopTracks(stream);
    video.srcObject = null;
    this.apply({ type: "sharing", on: false });
  }

  /** Ask for the microphone. Without it the session goes on, by typing. */
  private async openMic(run: Run): Promise<void> {
    const asking = (run.asking = Symbol());
    try {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (run.asking !== asking) return stopTracks(mic); // no longer wanted
      run.mic = mic;
      mic.getAudioTracks()[0]!.addEventListener("ended", () => {
        if (run.mic === mic) this.finish(run, "Micro đã ngắt.");
      });
      this.listen(run);
      this.apply({ type: "mic", on: true });
    } catch (error) {
      if (run.asking !== asking) return;
      run.closeMic();
      this.apply({ type: "mic", on: false, problem: describeMic(error) });
    } finally {
      if (run.asking === asking) run.asking = null;
    }
  }

  /** Connect the microphone, once both it and the worklet are there. */
  private listen(run: Run): void {
    if (!run.audio || !run.mic || !run.worklet) return;
    run.source = run.audio.createMediaStreamSource(run.mic);
    run.source.connect(run.worklet);
  }

  private frameIsDue(run: Run): boolean {
    const now = performance.now();
    const interval = this.snapshot.state.armed ? ARMED_FRAME_MS : FRAME_MS;
    if (now - run.lastFrame < interval) return false;
    run.lastFrame = now;
    return true;
  }

  // One at a time, and that matters: the server knows a frame was grabbed after
  // an action only because the one before it arrived after that action.
  private sendFrame(run: Run, { video, track }: Shared, encoder: FrameEncoder): void {
    if (run.encoding || !video.videoWidth || !this.frameIsDue(run)) return;
    // Stalled: the video would go on giving its last picture as if it were new.
    if (track.muted) return this.countFrame(run, false);
    run.encoding = true;
    const [resizeWidth, resizeHeight] = frameSize(video.videoWidth, video.videoHeight);
    createImageBitmap(video, { resizeWidth, resizeHeight })
      .then(async (bitmap) => {
        if (run.dead) return bitmap.close();
        const encoded = await encoder.encode(bitmap);
        if (run.writable && encoded.jpeg.byteLength < MAX_MESSAGE) run.sendFrame(encoded);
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
    const query = `token=${encodeURIComponent(token)}${run.served ? "&screen=server" : ""}`;
    const socket = new WebSocket(`ws://${location.host}/ws?${query}`);
    socket.binaryType = "arraybuffer";
    run.socket = socket;
    run.sent = 0;
    run.frames.clear();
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
        this.finish(run, `Không kết nối được. ${REOPEN}`);
      }
    };
  }

  private receive(run: Run, event: ServerEvent): void {
    if (event.type === "mic_answer") return this.changeMic(run, event.on, event.allowed);
    if (event.type === "speaker_answer") return this.changeSpeaker(event.on, event.allowed);
    if (event.type === "screen") return this.screenSeen(run, event);
    if (event.type === "confirm_request" && event.jpeg !== undefined) {
      const { jpeg, ...request } = event;
      return this.apply({ ...request, picture: decodeJpeg(jpeg) });
    }
    if (event.type === "confirm_request" && event.frame !== undefined) {
      const jpeg = run.frames.get(event.frame);
      return this.apply({ ...event, picture: jpeg ? new Blob([jpeg], { type: "image/jpeg" }) : null });
    }
    if (event.type === "interrupted") run.player?.flush();
    // Stopped, in whatever way: only the user turns it on again in this session.
    if (event.type === "armed" && !event.value) run.armedOnce = true;
    this.apply(event);
    if (event.type === "status" && event.state === "connected" && !run.armedOnce) {
      run.armedOnce = true;
      const { stops } = run;
      if (this.snapshot.state.level === "full" && stops !== null) this.turnOn({ type: "arm", stops });
    }
    // The server has given up on the model, so stop capturing for it.
    if (event.type === "status" && event.state === "error") this.finish(run, event.detail);
  }

  private screenSeen(run: Run, event: Extract<ServerEvent, { type: "screen" }>): void {
    run.many = event.many;
    this.apply(event);
    if (!event.watching) this.apply({ type: "warning", warning: NO_FRAMES });
    else if (this.snapshot.state.warning === NO_FRAMES) this.apply({ type: "warning", warning: null });
    this.monitorsChanged();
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
    if (!this.inApp()) this.unshare();
  }

  private apply(event: ServerEvent | LocalEvent): void {
    this.snapshot = { ...this.snapshot, state: reduce(this.snapshot.state, event) };
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}

/** Null if it is damaged: the sheet then says that there is no picture. */
function decodeJpeg(text: string): Blob | null {
  try {
    const bytes = Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
    return new Blob([bytes], { type: "image/jpeg" });
  } catch {
    return null;
  }
}

function describe(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return "Bạn chưa cho phép chia sẻ màn hình.";
  return `Không bắt đầu được (${name || "lỗi không rõ"}).`;
}

function describeMic(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  const problem =
    name === "NotAllowedError"
      ? "Bạn chưa cho phép dùng micro."
      : name === "NotFoundError"
        ? "Không tìm thấy micro."
        : "Không mở được micro.";
  return `${problem} Bạn vẫn có thể gõ tin nhắn.`;
}

function stopTracks(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}
