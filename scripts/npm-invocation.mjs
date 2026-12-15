/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

/**
 * Builds a shell-free command line that runs npm with the given arguments.
 *
 * Windows refuses to spawn `npm.cmd` without a shell since Node's fix for CVE-2024-27980
 * (`spawn EINVAL`), and a shell would re-parse arguments such as paths with spaces. Running
 * npm's own JS entry point with the current Node binary avoids both. `npm run` exposes that
 * entry point as `npm_execpath`, so the scripts that use this must be started through npm.
 *
 * @param {string[]} args - Arguments to pass to npm (e.g. `['pack', '--json']`).
 * @returns {{ command: string, args: string[] }} The executable and argument list for `spawn`/`execFile`.
 * @throws {Error} On Windows when not started through `npm run`, since `npm.cmd` cannot be spawned there.
 */
export function npmInvocation(args) {
  const npmCliPath = process.env.npm_execpath;

  if (npmCliPath && /\.[cm]?js$/.test(npmCliPath)) {
    return { command: process.execPath, args: [npmCliPath, ...args] };
  }

  if (process.platform === 'win32') {
    throw new Error(
      'On Windows this script must be started through `npm run` (npm_execpath is not set).',
    );
  }

  return { command: 'npm', args };
}
