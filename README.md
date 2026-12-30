# k6 Performance Testing Demo

[![k6 performance tests](https://github.com/joadguer/qa-k6-demo/actions/workflows/ci.yml/badge.svg)](https://github.com/joadguer/qa-k6-demo/actions/workflows/ci.yml)

Smoke, load and stress tests written with **k6**, running in GitHub Actions against a small local API with a **known capacity limit**. Nothing is sent to third-party servers, and anyone can reproduce the results.

This is an original demo project. It contains no code or data from any employer or client.

## The tests

| Test | Question | Traffic | Time |
|---|---|---|---:|
| **Smoke** | Is the API up and correct? | 1 user | 10 s |
| **Load** | Does it meet its targets under expected traffic? | 30 visitors + 50 purchases/s | 40 s |
| **Stress** | Does it degrade cleanly past its limit, and recover? | up to 800 orders/s, then 100/s | 45 s |
| **Gates** | Do the thresholds fail when the API gets worse? | smoke test against 1 healthy and 2 broken APIs | 10 s |

## Run it

Requirements: [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) and Node.js 20+. There are no npm packages to install.

```bash
npm run test:smoke
npm run test:load
npm run test:stress
npm run test:gates
```

Each command starts a fresh API on a free port, runs k6 and stops the API. Summaries are saved in `results/` as Markdown and JSON.

## What it shows

- **Thresholds as pass/fail rules:** k6 exits with an error when a target is missed, so CI fails too.
- **Limits per endpoint:** a slow endpoint cannot hide behind the average of a fast one.
- **Closed and open traffic models:** visitors wait for each page; purchases keep arriving at a fixed rate even if the API slows down.
- **Correctness under load:** every purchase checks its total and reads the order back, not just the status code.
- **Expected errors handled properly:** intentional `400`, `401` and `503` responses do not count as failures.
- **Tests that can fail:** `test:gates` adds 400 ms of delay, then makes 1 in 5 requests fail, and confirms that k6 catches both.

## Stress test: finding the limit

Orders go through 20 workers that take 40 ms each, so the API can handle about **500 orders per second**. Up to 100 more can wait in line. After that, the API answers `503` with a `Retry-After` header.

The test sends up to 800 orders per second. One local run (Intel i7-13700H, k6 2.4.0):

| What was checked | Result |
|---|---:|
| Overload responses that were a valid order or a clean `503` | 100% |
| Orders rejected with `503` | 4,076 |
| p95 of accepted orders during the overload | 242 ms |
| p95 of `/health` during the overload | 0.9 ms |
| Orders accepted after the overload | 100% |

Accepted orders stay fast because the queue is bounded: the API rejects the excess instead of making everyone wait.

## Limitations

- The API is a mock with simulated processing time, so these numbers show the method, not real production performance.
- k6 and the API share one machine. A real test would run them separately.
- The tests are short to keep CI fast. Finding memory leaks would need a soak test of several hours.

## Structure

```text
server/api.js      API under test: limited workers, bounded queue, fault injection
tests/             smoke.js · load.js · stress.js
lib/               shared requests and checks, summary report
scripts/           run.js (API + k6) · verify-gates.js
```
