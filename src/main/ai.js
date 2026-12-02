// Optional AI helper: "Break it down for me" turns a project into a first move you could start in
// two minutes, plus a few next small steps. Off until you add your own Anthropic API key.
//
// Privacy: only the project's title, its section name and its current first step (if any) are sent.
// The key is encrypted with Windows' own data protection (Electron safeStorage) and never written
// to settings.json.

const fs = require('fs');
const path = require('path');

const MODEL = 'claude-opus-5-5';

const SCHEMA = {
  type: 'object',
  properties: {
    first: { type: 'string', description: 'One physical action that takes under two minutes and needs no decisions.' },
    next: { type: 'array', items: { type: 'string' }, description: 'Up to four small steps that follow, in order.' },
  },
  required: ['first', 'next'],
  additionalProperties: false,
};

const SYSTEM = [
  'You help someone with ADHD get started on their own projects. Starting is the hardest part for them.',
  'Given a project, reply with the very first move: one concrete, physical action that takes under two minutes and needs no decisions',
  '(for example "Open the session file and press play", not "Work on the mix").',
  'Then give up to four small next steps in order, each one a single action.',
  'Every step is under 80 characters, plain words, no numbering, no emoji, and no advice or encouragement.',
].join(' ');

/** The request body for one breakdown. Pure, so it can be tested. */
function buildRequest({ title, section, nextStep }) {
  const lines = [`Project: ${String(title || '').slice(0, 140)}`];
  if (section) lines.push(`Area of life: ${String(section).slice(0, 40)}`);
  if (nextStep) lines.push(`Their current first step (improve on it if it's vague): ${String(nextStep).slice(0, 140)}`);
  return {
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: lines.join('\n') }],
  };
}

/** Pull { first, next } out of a Messages API response, or throw a readable error. */
function parseResponse(res) {
  if (!res) throw new Error('No answer from the AI.');
  if (res.stop_reason === 'refusal') throw new Error('The AI declined this one. Try rewording the project name.');
  if (res.stop_reason === 'max_tokens') throw new Error('The AI ran out of room. Try again.');
  const text = (res.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('The AI sent something unexpected. Try again.'); }
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const first = clean(data.first);
  if (!first) throw new Error('The AI sent an empty step. Try again.');
  const next = (Array.isArray(data.next) ? data.next : []).map(clean).filter(Boolean).slice(0, 4);
  return { first, next };
}

/** Key storage on disk, encrypted. `safeStorage` is Electron's; tests pass a stand-in. */
function createKeyStore(dir, safeStorage) {
  const file = path.join(dir, 'ai-key.bin');
  return {
    has: () => fs.existsSync(file),
    get() {
      if (!fs.existsSync(file)) return null;
      try { return safeStorage.decryptString(fs.readFileSync(file)); } catch { return null; }
    },
    set(key) {
      const k = String(key || '').trim();
      if (!/^sk-ant-[\w-]{10,}$/.test(k)) throw new Error("That doesn't look like an Anthropic API key (it starts with sk-ant-).");
      if (!safeStorage.isEncryptionAvailable()) throw new Error("Windows can't encrypt the key on this machine, so it wasn't saved.");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, safeStorage.encryptString(k));
      return true;
    },
    clear() { try { fs.unlinkSync(file); } catch { /* already gone */ } return false; },
  };
}

/** Ask Claude for a breakdown. `makeClient(key)` returns an Anthropic SDK client. */
async function breakDown(item, { keys, makeClient }) {
  const key = keys.get();
  if (!key) throw new Error('Add your Anthropic API key first (⋯ → AI helper).');
  const client = makeClient(key);
  let res;
  try {
    // If the model declines, the API retries on a fallback model inside the same call.
    res = await client.beta.messages.create({ ...buildRequest(item), betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (e) {
    const status = e && e.status;
    if (status === 401) throw new Error('The API key was rejected. Check it under ⋯ → AI helper.');
    if (status === 429) throw new Error('Too many requests right now. Try again in a minute.');
    if (status >= 500) throw new Error('The AI service is having trouble. Try again shortly.');
    throw new Error(`Couldn't reach the AI: ${e && e.message ? e.message : e}`);
  }
  return parseResponse(res);
}

module.exports = { MODEL, buildRequest, parseResponse, createKeyStore, breakDown };
