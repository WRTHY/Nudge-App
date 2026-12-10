// One test per pasted Claude reply in fixtures/claude-replies/. Drop a new .txt in that folder
// (Claude's reply, exactly as you'd paste it into Nudge) and it's graded on the next run.
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'claude-replies');

export default function generateTests() {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.txt'))
    .sort()
    .map((f) => ({
      description: f.replace(/\.txt$/, ''),
      vars: { reply: readFileSync(join(dir, f), 'utf8') },
    }));
}
