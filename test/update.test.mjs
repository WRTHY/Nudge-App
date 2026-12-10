import test from 'node:test';
import assert from 'node:assert';
import { updateWords, updateLink } from '../src/renderer/update.mjs';

test('the bar says restart for Windows and the Mac swap', () => {
  const w = updateWords({ status: 'ready', how: 'restart', next: '0.27.0' });
  assert.equal(w.title, 'Nudge 0.27.0 is ready');
  assert.equal(w.go, 'Restart to update');
});

test('the bar says open installer for the Mac dmg', () => {
  const w = updateWords({ status: 'ready', how: 'dmg', next: '0.27.0' });
  assert.equal(w.go, 'Open installer');
  assert.match(w.msg, /Applications/);
  assert.equal(updateLink({ status: 'ready', how: 'dmg', next: '0.27.0' }), 'Install 0.27.0');
});

test('the bar sends the portable copy to the releases page', () => {
  const w = updateWords({ status: 'available', mode: 'manual', next: '0.27.0' });
  assert.equal(w.go, 'Download');
  assert.match(w.msg, /can't update itself/);
  assert.equal(updateLink({ status: 'downloading', next: '0.27.0', percent: 40 }), 'Downloading 0.27.0… 40%');
});
