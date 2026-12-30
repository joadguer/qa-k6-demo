// Smoke: one user, a few seconds. Is the API up, correct and reasonably fast?
import http from 'k6/http';
import { check, sleep } from 'k6';
import { createOrder, health, login, purchase } from '../lib/api.js';
import { summaryFor } from '../lib/summary.js';

export const options = {
  vus: 1,
  duration: '10s',
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
    http_req_duration: ['p(95)<300'],
  },
};

export const setup = () => ({ token: login() });

export default function ({ token }) {
  check(health(), { 'health: status 200': (r) => r.status === 200 });
  purchase(token);

  // These responses are supposed to be errors, so they must not count as failed requests.
  const expect = (status) => ({ responseCallback: http.expectedStatuses(status) });
  check(createOrder({ productId: 1, quantity: 1 }, null, expect(401)), {
    'order without token: status 401': (r) => r.status === 401,
  });
  check(createOrder({ productId: 1, quantity: 0 }, token, expect(400)), {
    'order with quantity 0: status 400': (r) => r.status === 400,
  });
  sleep(0.5);
}

export const handleSummary = summaryFor('smoke');
