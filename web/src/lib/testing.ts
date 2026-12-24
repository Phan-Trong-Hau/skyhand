/** Fakes of the browser APIs, for tests only. */

class FakeNode {
  connect(to: unknown) {
    return to;
  }
  disconnect() {}
}

export class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  startedAt: number | null = null;
  stopped = false;
  onended: (() => void) | null = null;
  start(at: number) {
    this.startedAt = at;
  }
  stop() {
    this.stopped = true;
  }
}

export class FakeBuffer {
  data: Float32Array;
  duration: number;
  constructor(
    length: number,
    readonly sampleRate: number,
  ) {
    this.data = new Float32Array(length);
    this.duration = length / sampleRate;
  }
  getChannelData() {
    return this.data;
  }
}

export class FakeAudioContext {
  static all: FakeAudioContext[] = [];
  currentTime = 0;
  sampleRate = 48000;
  state = "running";
  closes = 0;
  onstatechange: (() => void) | null = null;
  sources: FakeSource[] = [];
  gains: { gain: { value: number } }[] = [];
  destination = new FakeNode();
  audioWorklet = { addModule: async (_url: string) => {} };
  constructor() {
    FakeAudioContext.all.push(this);
  }
  createBuffer(_channels: number, length: number, rate: number) {
    return new FakeBuffer(length, rate);
  }
  createBufferSource() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createAnalyser() {
    return Object.assign(new FakeNode(), { fftSize: 256, getFloatTimeDomainData: () => {} });
  }
  createMediaStreamSource() {
    return new FakeNode();
  }
  createGain() {
    const node = Object.assign(new FakeNode(), { gain: { value: 1 } });
    this.gains.push(node);
    return node;
  }
  async resume() {
    this.state = "running";
  }
  async close() {
    this.closes++;
    this.state = "closed";
  }
}
