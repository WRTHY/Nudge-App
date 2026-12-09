// Turn a run into something a person can read: a Markdown transcript attached to the test, and a
// short JSON summary the health dashboard picks up.

import type { Intent } from '../../../intents/intent';
import type { IntentResult } from './run';

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}… (${s.length - n} more characters)` : s);

export function transcript(intent: Intent, r: IntentResult): string {
  const { agent } = r;
  const md: string[] = [];
  md.push(`# ${intent.id}: ${r.status}`, '');
  md.push(`> ${intent.goal}`, '');
  md.push(`${r.explanation}`, '');
  md.push('## Outcomes (checked by code, never shown to the agent)', '');
  for (const o of r.outcomes) md.push(`- ${o.ok ? '✅' : '❌'} ${o.outcome}${o.detail ? ` — ${o.detail}` : ''}`);
  md.push('', '## What the agent reported', '');
  if (agent.verdict) {
    md.push(`- **Achieved:** ${agent.verdict.achieved ? 'yes' : 'no'}`);
    md.push(`- **Summary:** ${agent.verdict.summary}`);
    md.push(`- **Evidence:** ${agent.verdict.evidence}`);
    md.push(`- **Friction:** ${agent.verdict.friction || '(none)'}`);
  } else {
    md.push('_No report: it stopped without calling finish._');
  }
  md.push('', `## Run`, '');
  md.push(`${agent.model}, ${agent.turns} turns, ${agent.steps.length} tool calls, ${r.seconds}s. ` +
    `Tokens: ${agent.usage.input} in, ${agent.usage.cacheRead} from cache, ${agent.usage.cacheWrite} cached, ${agent.usage.output} out` +
    `${agent.costUsd != null ? ` (about $${agent.costUsd.toFixed(2)})` : ''}.`, '');
  md.push('## Steps', '');
  agent.steps.forEach((s, i) => {
    const { element, target, ...rest } = s.input as Record<string, unknown>;
    const what = element ? ` ${element}${target ? ` [${target}]` : ''}` : '';
    const args = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
    md.push(`${i + 1}. \`${s.tool}\`${what}${args}${s.refused ? ' — **refused**' : ''}`);
    const firstLines = s.result.split('\n').filter((l) => l.trim()).slice(0, 3).join(' / ');
    if (firstLines) md.push(`   <sub>${clip(firstLines, 240).replace(/</g, '&lt;')}</sub>`);
  });
  if (agent.notes.length) md.push('', '## Its notes along the way', '', ...agent.notes.map((n) => `- ${clip(n.replace(/\n+/g, ' '), 400)}`));
  md.push('', '## Final screen', '', '```yaml', clip(r.screen, 12_000), '```');
  return md.join('\n');
}

/** The per-run row the health dashboard reads (as a test annotation, so it lands in the JSON report). */
export function summary(intent: Intent, r: IntentResult) {
  return {
    id: intent.id,
    flow: intent.flow,
    status: r.status,
    steps: r.agent.steps.length,
    seconds: r.seconds,
    model: r.agent.model,
    tokens: r.agent.usage.input + r.agent.usage.cacheRead + r.agent.usage.cacheWrite + r.agent.usage.output,
    costUsd: r.agent.costUsd,
    friction: r.agent.verdict?.friction || '',
    failed: r.outcomes.filter((o) => !o.ok).map((o) => o.outcome),
  };
}
