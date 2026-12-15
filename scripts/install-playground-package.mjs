/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { npmInvocation } from './npm-invocation.mjs';

const execFileAsync = promisify(execFile);
const rootDir = process.cwd();
const npmCacheDir = path.join(rootDir, '.npm-cache');

/**
 * Runs npm in the repo root with an isolated cache directory.
 *
 * @param {string[]} npmArgs - Arguments to pass to npm.
 * @returns {Promise<{ stdout: string, stderr: string }>} The captured output of the npm process.
 * @throws {Error} If npm exits with a non-zero code or cannot be started.
 */
async function runNpm(npmArgs) {
  await fs.mkdir(npmCacheDir, { recursive: true });
  const { command, args } = npmInvocation(npmArgs);
  return execFileAsync(command, args, {
    cwd: rootDir,
    env: {
      ...process.env,
      npm_config_cache: npmCacheDir,
    },
  });
}

const { stdout } = await runNpm(['pack', '--json']);
const packResult = JSON.parse(stdout);
const tarballName = packResult?.[0]?.filename;

if (!tarballName) {
  throw new Error('Failed to determine packed tarball name.');
}

const tarballPath = path.join(rootDir, tarballName);

try {
  await runNpm(['install', '--workspace', 'astro-blocks-playground', '--no-save', tarballPath]);
} finally {
  await fs.rm(tarballPath, { force: true });
}
