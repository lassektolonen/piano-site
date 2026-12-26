// @ts-nocheck The audio thread's own globals (AudioWorkletProcessor, registerProcessor) are not among the page's, which the type check knows.
/**
 * The capture processor of sound input. It runs on the audio thread, takes the microphone
 * (one input, mixed to one channel) and hands it to the page in blocks of 512 frames, about
 * 12 ms: short, because a block is not heard before it is full.
 *
 * Messages out: { type: 'block', samples }   (Float32Array, transferred)
 *
 * The capture of spike S3's listening page, which ran on an iPad Air (M3) on 2026-12-12, cut
 * down to what the app needs. As part of the app: untested on device.
 */

const BLOCK = 512;

class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(BLOCK);
    this.fill = 0;
  }

  /** @param {Float32Array[][]} inputs */
  process(inputs) {
    const channels = inputs[0] ?? [];
    const quantum = channels[0]?.length ?? 0;
    for (let k = 0; k < quantum; k += 1) {
      let sum = 0;
      for (const channel of channels) sum += channel[k] ?? 0;
      this.samples[this.fill] = sum / channels.length;
      this.fill += 1;
      if (this.fill === BLOCK) {
        const samples = this.samples;
        this.port.postMessage({ type: 'block', samples }, [samples.buffer]);
        this.samples = new Float32Array(BLOCK);
        this.fill = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture', Capture);
