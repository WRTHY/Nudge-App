// promptfoo provider for the Ask Claude route: a reply pasted back into Nudge.
// Runs it through the app's own parser (parsePasted), so the eval grades exactly what lands on the card.
import { parsePasted } from '../../src/renderer/breakdown.mjs';

export default class PastedReply {
  id() { return 'nudge:pasted-reply'; }
  async callApi(prompt) {
    return { output: parsePasted(prompt).join('\n') };
  }
}
