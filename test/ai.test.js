const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildRequest, parseResponse, createKeyStore, breakDown, MODEL } = require('../src/main/ai');

const reply = (obj, extra = {}) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(obj) }], ...extra });
const fakeSafe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(`enc:${s}`), decryptString: (b) => b.toString().slice(4) };

test('the request sends only the title, section and current step, as structured output', () => {
  const r = buildRequest({ title: 'Finish the chorus', section: 'Music', nextStep: 'work on it' });
  assert.equal(r.model, MODEL);
  assert.equal(r.output_config.format.type, 'json_schema');
  assert.equal(r.messages.length, 1);
  assert.match(r.messages[0].content, /Project: Finish the chorus/);
  assert.match(r.messages[0].content, /Area of life: Music/);
  assert.match(r.messages[0].content, /work on it/);
});

test('parseResponse cleans and caps the steps', () => {
  const out = parseResponse(reply({ first: '  Open the   session ', next: ['a', '', 'b', 'c', 'd', 'e'] }));
  assert.deepEqual(out, { first: 'Open the session', next: ['a', 'b', 'c', 'd'] });
});

test('parseResponse turns refusals and junk into readable errors', () => {
  assert.throws(() => parseResponse({ stop_reason: 'refusal', content: [] }), /declined/);
  assert.throws(() => parseResponse({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'nope' }] }), /unexpected/);
  assert.throws(() => parseResponse(reply({ first: '', next: [] })), /empty/);
});

test('the key is stored encrypted and can be removed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nudge-ai-'));
  const keys = createKeyStore(dir, fakeSafe);
  assert.equal(keys.has(), false);
  assert.throws(() => keys.set('hello'), /Anthropic API key/);
  keys.set('sk-ant-api03-abcdefghijklmnop');
  assert.equal(keys.has(), true);
  assert.ok(!fs.readFileSync(path.join(dir, 'ai-key.bin')).toString().startsWith('sk-ant'), 'not stored as plain text');
  assert.equal(keys.get(), 'sk-ant-api03-abcdefghijklmnop');
  keys.clear();
  assert.equal(keys.has(), false);
});

test('breakDown needs a key, calls the client and maps API errors', async () => {
  const none = { get: () => null };
  await assert.rejects(breakDown({ title: 'x' }, { keys: none, makeClient: () => null }), /Add your Anthropic API key/);
  const keys = { get: () => 'sk-ant-test' };
  let sent;
  const ok = { beta: { messages: { create: async (body) => { sent = body; return reply({ first: 'Open it', next: ['Play it'] }); } } } };
  assert.deepEqual(await breakDown({ title: 'Song' }, { keys, makeClient: () => ok }), { first: 'Open it', next: ['Play it'] });
  assert.equal(sent.fallbacks, 'default');
  const bad = { beta: { messages: { create: async () => { const e = new Error('nope'); e.status = 401; throw e; } } } };
  await assert.rejects(breakDown({ title: 'Song' }, { keys, makeClient: () => bad }), /rejected/);
});
