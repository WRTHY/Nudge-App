// promptfoo provider for Nudge's free starter-move library (no model, no key).
// Input: the test's vars { title, section }. Output: the steps, one per line, in card order.
import { starterSteps } from '../../src/renderer/breakdown.mjs';

export default class StarterLibrary {
  id() { return 'nudge:starter-library'; }
  async callApi(_prompt, context) {
    const { title = '', section = '' } = context?.vars ?? {};
    const { label, first, next } = starterSteps({ title, section });
    return { output: [first, ...next].join('\n'), metadata: { label: label || 'fallback' } };
  }
}
