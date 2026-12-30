// Starts a fresh API on a free port, runs one k6 test against it and stops the API.
// Usage: node scripts/run.js <smoke|load|stress>
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Runs the test and resolves with k6's exit code (0 = passed, 99 = a threshold failed). */
export async function runTest(name, { faults = {}, resultName = name, quiet = false } = {}) {
  mkdirSync(`${root}/results`, { recursive: true });

  const api = spawn(process.execPath, ['server/api.js'], {
    cwd: root,
    env: { ...process.env, ...faults, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    const baseUrl = await new Promise((resolve, reject) => {
      createInterface({ input: api.stdout }).once('line', (line) => resolve(line.split(' ').at(-1)));
      api.once('error', reject);
      api.once('exit', (code) => reject(new Error(`API exited early with code ${code}`)));
    });

    const args = ['run', '--quiet', '-e', `BASE_URL=${baseUrl}`, '-e', `RESULT_NAME=${resultName}`, `tests/${name}.js`];
    const k6 = spawn('k6', args, { cwd: root, stdio: quiet ? 'ignore' : 'inherit' });
    return await new Promise((resolve, reject) => {
      k6.once('error', (error) => reject(new Error(`Could not start k6. Is it installed? ${error.message}`)));
      k6.once('exit', (code) => resolve(code ?? 1));
    });
  } finally {
    api.kill();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = process.argv[2];
  if (!['smoke', 'load', 'stress'].includes(name)) {
    console.error('Usage: node scripts/run.js <smoke|load|stress>');
    process.exit(2);
  }
  process.exitCode = await runTest(name);
}
