import { test, expect, withData, useKeyStorage } from '../fixtures';

// A fake key in the right shape. It only ever reaches the local mock server.
const FAKE_KEY = 'sk-ant-e2e-0000000000000000';

test.describe('AI breakdown (Anthropic API mocked)', () => {
  // Break it down lives on the evening launch card (Up next is just a task, a time and Start).
  test.use({ ...withData((s) => { s.withoutStarterRoutine(); s.item('Finish the remix', { section: 'Music', nextStep: null }); }), settings: { strip: false, theme: 'light', launch: true, windDown: false, nudgeStyle: 'off', projectTime: '04:00' } });

  test('without a key, it never calls the API (the free route is in breakdown.spec)', async ({ nudge, anthropic }) => {
    await expect(nudge.launch.item).toHaveText('Finish the remix');
    await nudge.launch.breakItDown();
    await expect(nudge.launch.askClaude).toBeVisible();
    expect(anthropic.requests).toHaveLength(0);
    await nudge.openSettings('AI helper');
    await expect(nudge.aiHelper.state).toHaveText('No key saved yet.');
  });

  test('rejects something that is not an Anthropic key', async ({ nudge, anthropic }) => {
    await nudge.openSettings('AI helper');
    await nudge.aiHelper.saveKey('not-a-key');
    await expect(nudge.aiHelper.state).toContainText("doesn't look like an Anthropic API key");
    expect(anthropic.requests).toHaveLength(0);
  });

  test.describe('with a key saved', () => {
    test.beforeEach(async ({ app, nudge }) => {
      await useKeyStorage(app);
      await nudge.openSettings('AI helper');
      await nudge.aiHelper.saveKey(FAKE_KEY);
      await expect(nudge.aiHelper.root).toBeHidden();
      await nudge.toast.expectMessage(/AI helper is on/);
    });

    test('breaks a project into a first move, and Use saves it as the first step', async ({ nudge, anthropic }) => {
      anthropic.replyWithSteps('Open the remix session', ['Solo the vocal', 'Bounce a rough mix'], { delayMs: 300 });
      await nudge.launch.breakItDown();
      await expect(nudge.launch.aiSteps).toContainText('Thinking of a first move');
      await expect(nudge.launch.aiStep(0)).toContainText('Open the remix session');
      await expect(nudge.launch.aiSteps.locator('li')).toHaveCount(3);

      await nudge.launch.aiStep(0).getByRole('button', { name: 'Use as first step' }).click();
      await expect(nudge.launch.step).toContainText('Open the remix session');
      await expect(nudge.launch.aiSteps).toHaveCount(0);
    });

    test('sends only the project name, section and step, with the saved key', async ({ nudge, anthropic }) => {
      anthropic.replyWithSteps('Open the remix session', []);
      await nudge.launch.breakItDown();
      await expect(nudge.launch.aiStep(0)).toBeVisible();

      expect(anthropic.requests).toHaveLength(1);
      const [req] = anthropic.requests;
      expect(req.method).toBe('POST');
      expect(req.path).toContain('/v1/messages');
      expect(req.headers.authorization ?? `Bearer ${req.headers['x-api-key']}`).toBe(`Bearer ${FAKE_KEY}`);
      expect(req.body.messages).toEqual([{ role: 'user', content: 'Project: Finish the remix\nArea of life: Music' }]);
      expect(req.body.output_config.format.type).toBe('json_schema');
    });

    test('shows a readable error when the API rejects the key', async ({ nudge, anthropic }) => {
      anthropic.replyWithError(401, 'invalid x-api-key');
      await nudge.launch.breakItDown();
      await expect(nudge.launch.aiSteps.locator('.ai-err')).toHaveText('The API key was rejected. Check it in Settings → General → AI helper.');
      await nudge.launch.aiSteps.getByRole('button', { name: 'Close' }).click();
      await expect(nudge.launch.aiSteps).toHaveCount(0);
    });

    test('the key can be removed again, and the free route comes back', async ({ nudge, anthropic }) => {
      await nudge.openSettings('AI helper');
      await expect(nudge.aiHelper.state).toContainText('A key is saved');
      await nudge.aiHelper.root.getByRole('button', { name: 'Remove key' }).click();
      await nudge.toast.expectMessage('AI key removed');
      await nudge.launch.breakItDown();
      await expect(nudge.launch.askClaude).toBeVisible();
      expect(anthropic.requests).toHaveLength(0);
    });
  });
});
