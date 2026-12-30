// Load: expected traffic, well under capacity. Does the API meet its targets?
import { sleep } from 'k6';
import { browse, login, purchase } from '../lib/api.js';
import { summaryFor } from '../lib/summary.js';

export const options = {
  // p(99) is not in k6's default summary, and one threshold below uses it.
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    // Closed model: visitors who look around and pause between pages.
    visitors: {
      executor: 'ramping-vus',
      exec: 'visit',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 30 },
        { duration: '25s', target: 30 },
        { duration: '5s', target: 0 },
      ],
    },
    // Open model: purchases arrive at a fixed rate, even if the API slows down.
    buyers: {
      executor: 'constant-arrival-rate',
      exec: 'buy',
      rate: 50,
      timeUnit: '1s',
      duration: '40s',
      preAllocatedVUs: 30,
      maxVUs: 100,
    },
  },
  thresholds: {
    checks: ['rate>0.99'],
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:list-products}': ['p(95)<150'],
    'http_req_duration{name:create-order}': ['p(95)<200', 'p(99)<400'],
    'http_req_duration{name:get-order}': ['p(95)<100'],
    // Dropped iterations mean k6 could not generate the traffic we asked for.
    dropped_iterations: ['count==0'],
  },
};

export const setup = () => ({ token: login() });

export function visit() {
  browse();
  sleep(0.5 + Math.random());
}

export function buy({ token }) {
  purchase(token);
}

export const handleSummary = summaryFor('load');
