/**
 * What a step's Learn page says aloud (docs/UI.md §9, *Learn*): its paragraphs, and *At the keys*
 * with what to do there, in that order, as the page shows them. The title is not read. The browser's
 * voice (`speechSynthesis`) is given one paragraph at a time, the next when the one before has
 * ended: WebKit drops a long utterance, and one of many queued at once. A paragraph longer than
 * `SAY_MAX` is said in parts, broken after a sentence.
 *
 * Pure module: no DOM, no speech; src/ui/lesson.js speaks.
 */

/** @typedef {import('./course.js').Step} Step */

/** The longest text given to the voice at once, in characters, where a paragraph can be broken. */
export const SAY_MAX = 240;

/**
 * The page's words, paragraph by paragraph, as they are read.
 * @param {Step} step
 * @returns {string[]}
 */
export const pageWords = (step) => [...step.learn.say, ...(step.learn.keys ? ['At the keys.', step.learn.keys] : [])];

/**
 * The texts given to the voice one after another: each paragraph, and one longer than `max` in
 * parts of whole sentences, each as long as it can be within `max` (a sentence longer than that
 * is a part of its own).
 * @param {readonly string[]} paragraphs
 * @param {number} [max]
 * @returns {string[]}
 */
export function utterances(paragraphs, max = SAY_MAX) {
  return paragraphs.flatMap((paragraph) => {
    const text = paragraph.trim();
    if (text === '') return [];
    if (text.length <= max) return [text];
    const sentences = text.match(/[^.!?]+[.!?]+(?:[’”'"]+)?(?:\s+|$)|[^.!?]+$/g) ?? [text];
    /** @type {string[]} */
    const parts = [];
    let part = '';
    for (const sentence of sentences.map((one) => one.trim()).filter(Boolean)) {
      if (part !== '' && part.length + 1 + sentence.length > max) {
        parts.push(part);
        part = sentence;
      } else part = part === '' ? sentence : `${part} ${sentence}`;
    }
    if (part !== '') parts.push(part);
    return parts;
  });
}

/**
 * The voice to read with: a British English one where the device has it, else any English one,
 * else none. Only a voice that speaks on the device itself: a browser may offer others, which
 * send the text to its maker, and the app sends nothing anywhere (docs/PRIVACY.md).
 * @template {{ lang: string, localService: boolean }} V
 * @param {readonly V[]} voices
 * @returns {V | null}
 */
export function voiceFor(voices) {
  const own = voices.filter((one) => one.localService);
  return own.find((one) => one.lang.replace('_', '-') === 'en-GB') ?? own.find((one) => one.lang.toLowerCase().startsWith('en')) ?? null;
}
