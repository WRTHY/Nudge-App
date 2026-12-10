// promptfoo JavaScript assertions: file://lib/asserts.cjs:<name>. Each wraps one rubric check.
// (CommonJS shim so promptfoo can call named functions; the rubric itself is ESM.)
const load = () => import('./rubric.mjs');
const wrap = (name) => async (output) => {
  const r = await load();
  return r.CHECKS[name](r.toSteps(output));
};
module.exports = {
  count: wrap('count'),
  verbFirst: wrap('verbFirst'),
  concrete: wrap('concrete'),
  quickStart: wrap('quickStart'),
  short: wrap('short'),
};

// The starter library picked the expected kind of project (music, fitness, ...). vars.kind = expected label.
module.exports.routedTo = async (_output, context) => {
  const { starterSteps } = await import('../../src/renderer/breakdown.mjs');
  const { title = '', section = '', kind } = context.vars;
  const got = starterSteps({ title, section }).label || 'fallback';
  return { pass: got === kind, score: got === kind ? 1 : 0, reason: `Picked ${got} (want ${kind})` };
};
