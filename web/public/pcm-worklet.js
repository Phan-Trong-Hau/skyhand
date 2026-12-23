// Runs on the audio thread and hands the microphone to the page in ~40 ms
// chunks. The page also paces screen frames by them: unlike its own timers,
// these are not throttled while the tab is hidden.
class PcmWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.round(sampleRate * 0.04);
    this.chunk = new Float32Array(this.size);
    this.length = 0;
    this.done = false;
    this.port.onmessage = () => {
      this.done = true;
    };
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    const count = input?.length ?? 128; // silence keeps the pace
    for (let i = 0; i < count; i++) {
      this.chunk[this.length++] = input?.[i] ?? 0;
      if (this.length === this.size) {
        this.port.postMessage(this.chunk, [this.chunk.buffer]);
        this.chunk = new Float32Array(this.size);
        this.length = 0;
      }
    }
    return !this.done;
  }
}

registerProcessor("pcm-worklet", PcmWorklet);
