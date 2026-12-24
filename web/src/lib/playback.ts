import { rms } from "./pcm";

const RATE = 24000;
const LEAD = 0.02; // seconds of slack before the first chunk

/** Plays the model's 24 kHz s16 PCM as it arrives. */
export class PcmPlayer {
  private readonly context: AudioContext;
  private readonly analyser: AnalyserNode;
  private readonly volume: GainNode;
  private readonly samples: Float32Array<ArrayBuffer>;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private next = 0;
  private closed = false;

  constructor(context: AudioContext = new AudioContext()) {
    this.context = context;
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 256;
    // After the analyser, so that the orb still moves while muted.
    this.volume = context.createGain();
    this.analyser.connect(this.volume).connect(context.destination);
    this.samples = new Float32Array(this.analyser.fftSize);
  }

  push(buf: ArrayBuffer): void {
    const length = buf.byteLength >> 1;
    if (this.closed || !length) return;
    if (this.context.state !== "running") this.context.resume().catch(() => {});
    const pcm = new Int16Array(buf, 0, length);
    const buffer = this.context.createBuffer(1, length, RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) channel[i] = pcm[i]! / 0x8000;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.analyser);
    source.onended = () => {
      this.sources.delete(source);
      source.disconnect();
    };
    const at = Math.max(this.context.currentTime + LEAD, this.next);
    source.start(at);
    this.next = at + buffer.duration;
    this.sources.add(source);
  }

  mute(muted: boolean): void {
    this.volume.gain.value = muted ? 0 : 1;
  }

  flush(): void {
    for (const source of this.sources) {
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    this.next = 0;
  }

  level(): number {
    if (this.closed || !this.sources.size) return 0;
    this.analyser.getFloatTimeDomainData(this.samples);
    return rms(this.samples);
  }

  close(): void {
    if (this.closed) return;
    this.flush();
    this.closed = true;
    this.context.close().catch(() => {});
  }
}
