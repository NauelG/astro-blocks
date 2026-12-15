/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { npmInvocation } from './npm-invocation.mjs';

const rootDir = process.cwd();
const npmCacheDir = path.join(rootDir, '.npm-cache');

await fs.mkdir(npmCacheDir, { recursive: true });

const { command, args } = npmInvocation(['pack']);
const child = spawn(command, args, {
  cwd: rootDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    npm_config_cache: npmCacheDir,
  },
});

const exitCode = await new Promise((resolve, reject) => {
  child.on('close', resolve);
  child.on('error', reject);
});

if (exitCode !== 0) {
  throw new Error(`npm pack exited with code ${exitCode}`);
}
