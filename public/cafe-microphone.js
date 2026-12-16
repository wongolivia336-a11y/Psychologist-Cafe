// Batch mono PCM off the main thread. The output stays silent.
class CafeMicrophone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(2048);
    this.offset = 0;
  }
  process(inputs) {
    const block = inputs[0]?.[0];
    if (!block) return true;
    for (const sample of block) {
      this.frame[this.offset++] = sample;
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(2048);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("cafe-microphone", CafeMicrophone);
