// A performance test is only useful if it fails when the API gets worse.
// This runs the smoke test against a healthy API and two broken ones, and checks each exit code.
import { runTest } from './run.js';

const THRESHOLD_FAILED = 99; // exit code k6 uses when a threshold is crossed

const cases = [
  { name: 'healthy API', faults: {}, expected: 0 },
  { name: 'slow API (+400 ms)', faults: { FAULT_SLOW_MS: '400' }, expected: THRESHOLD_FAILED },
  { name: 'failing API (1 in 5 requests)', faults: { FAULT_ERROR_EVERY: '5' }, expected: THRESHOLD_FAILED },
];

// Each case has its own API and port, so they can run at the same time.
const codes = await Promise.all(
  cases.map(({ faults }, i) => runTest('smoke', { faults, resultName: `gate-${i}`, quiet: true })),
);

cases.forEach(({ name, expected }, i) => {
  const ok = codes[i] === expected;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: k6 exit code ${codes[i]}, expected ${expected}`);
  if (!ok) process.exitCode = 1;
});
