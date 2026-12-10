// Loads the app's own data layer (src/main/db.js, CommonJS) from test code.
//
// Playwright compiles tests to CommonJS; e2e loads them as ES modules, where there is no `require`
// or `__dirname`. createRequire from the repo root works in both, and every runner starts there.

import { createRequire } from 'node:module';
import path from 'node:path';

export function loadDataLayer<T>(module = './src/main/db'): T {
  return createRequire(path.resolve('package.json'))(module) as T;
}
