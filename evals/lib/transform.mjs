// Run a model's raw reply through Nudge's parser, so the rubric grades what would land on the card.
import { parsePasted } from '../../src/renderer/breakdown.mjs';

export default function (output) {
  return parsePasted(output).join('\n');
}
