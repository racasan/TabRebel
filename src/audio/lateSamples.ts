import type { synth } from '@coderline/alphatab';

/**
 * alphaTab makes a new audio output for every note. Samples that the last output asked for can still
 * arrive at the new one, which then asks for more than its buffer holds and skips parts of the note.
 * This keeps those samples in line, so the new output gets one answer for each time it asks.
 */
export function holdLateSamples(output: synth.ISynthOutput): void {
  const play = output.play.bind(output);
  const addSamples = output.addSamples.bind(output);
  let unanswered = 0;
  let late = 0;
  let waiting: Float32Array[] = [];

  output.sampleRequest.on(() => { unanswered += 1; });
  output.play = () => {
    late = unanswered;
    waiting = [];
    play();
  };
  output.addSamples = (samples) => {
    unanswered = Math.max(0, unanswered - 1);
    waiting.push(samples);
    if (late > 0) {
      late -= 1;
      return;
    }
    addSamples(waiting.shift() ?? samples);
  };
}
