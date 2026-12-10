// The exact prompt Nudge copies for "Ask Claude", built by the app's own buildPrompt.
import { buildPrompt } from '../../src/renderer/breakdown.mjs';

export default function ({ vars }) {
  return buildPrompt({ title: vars.title, section: vars.section, goal: vars.goal, nextStep: vars.nextStep });
}
