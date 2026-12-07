/* global AudioWorkletProcessor, registerProcessor */
// Send PCM in batches; the output stays silent because the live mix already
// reaches the speakers through its own connection.
class PianoCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(8192);
    this.used = 0;
    this.running = true;
    this.port.onmessage = () => {
      this.running = false;
      this.flush();
      this.port.postMessage(null);
    };
  }
  flush() {
    if (!this.used) return;
    const block = this.samples.slice(0, this.used);
    this.port.postMessage(block.buffer, [block.buffer]);
    this.used = 0;
  }
  process(inputs, outputs) {
    if (!this.running) return false;
    const input = inputs[0][0];
    for (let i = 0; i < outputs[0][0].length; i++) {
      const sample = Math.max(-1, Math.min(1, input?.[i] ?? 0));
      this.samples[this.used++] = Math.round(sample * (sample < 0 ? 32768 : 32767));
      if (this.used === this.samples.length) this.flush();
    }
    return true;
  }
}
registerProcessor('songkit-piano-capture', PianoCapture);
