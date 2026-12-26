/**
 * The capture processor of the listening page. It runs on the audio thread, takes the
 * microphone (one input, mixed to one channel) and hands it to the page in blocks of 4096
 * frames; it also reports the loudest sample about 20 times a second for the meter.
 *
 * Messages in:  { type: 'start' } · { type: 'stop' }
 * Messages out: { type: 'meter', peak }                      always
 *               { type: 'block', frame, samples }            while recording (`frame`: the context's frame number of the first sample)
 *               { type: 'stopped' }                          after the last block
 */

const BLOCK = 4096;

class Listen extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false;
    this.stopping = false;
    this.samples = new Float32Array(BLOCK);
    this.fill = 0;
    this.blockFrame = 0;
    this.peak = 0;
    this.sinceMeter = 0;
    this.port.onmessage = (event) => {
      if (event.data.type === 'start') {
        this.recording = true;
        this.stopping = false;
        this.fill = 0;
      } else if (event.data.type === 'stop') {
        this.stopping = true;
      }
    };
  }

  flush() {
    if (this.fill === 0) return;
    const samples = this.samples.slice(0, this.fill);
    this.port.postMessage({ type: 'block', frame: this.blockFrame, samples }, [samples.buffer]);
    this.fill = 0;
  }

  /** @param {Float32Array[][]} inputs */
  process(inputs) {
    const channels = inputs[0] ?? [];
    const quantum = channels[0]?.length ?? 128;
    if (this.recording && this.fill === 0) this.blockFrame = currentFrame;
    for (let k = 0; k < quantum; k += 1) {
      let sum = 0;
      for (const channel of channels) sum += channel[k] ?? 0;
      const x = channels.length ? sum / channels.length : 0;
      const magnitude = Math.abs(x);
      if (magnitude > this.peak) this.peak = magnitude;
      if (this.recording) this.samples[this.fill + k] = x;
    }
    this.sinceMeter += quantum;
    if (this.sinceMeter >= sampleRate / 20) {
      this.port.postMessage({ type: 'meter', peak: this.peak });
      this.peak = 0;
      this.sinceMeter = 0;
    }
    if (this.recording) {
      this.fill += quantum;
      if (this.fill + quantum > BLOCK || this.stopping) this.flush();
      if (this.stopping) {
        this.recording = false;
        this.stopping = false;
        this.port.postMessage({ type: 'stopped' });
      }
    }
    return true;
  }
}

registerProcessor('listen', Listen);
