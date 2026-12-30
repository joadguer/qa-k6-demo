// Stress: push orders past capacity (about 500/s). Does the API degrade cleanly and recover?
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { createOrder, health, login } from '../lib/api.js';
import { summaryFor } from '../lib/summary.js';

const acceptedDuration = new Trend('accepted_order_duration', true);
const rejectedOrders = new Counter('rejected_orders');
const cleanResponses = new Rate('clean_responses');
const recoveredOrders = new Rate('recovered_orders');

export const options = {
  scenarios: {
    overload: {
      executor: 'ramping-arrival-rate',
      exec: 'overload',
      startRate: 100,
      timeUnit: '1s',
      preAllocatedVUs: 400,
      maxVUs: 800,
      stages: [
        { duration: '10s', target: 400 }, // below capacity
        { duration: '10s', target: 800 }, // cross it
        { duration: '10s', target: 800 }, // stay above it
      ],
    },
    // Health checks must keep answering while orders are saturated.
    probe: { executor: 'constant-vus', exec: 'probe', vus: 1, duration: '30s' },
    // Normal traffic again, a few seconds after the overload ends.
    recovery: {
      executor: 'constant-arrival-rate',
      exec: 'recover',
      startTime: '35s',
      rate: 100,
      timeUnit: '1s',
      duration: '10s',
      preAllocatedVUs: 50,
    },
  },
  thresholds: {
    // Every overload response is either a real order or an explicit 503. No timeouts, no 500s.
    clean_responses: ['rate==1'],
    // The overload has to be real, otherwise this test proves nothing.
    rejected_orders: ['count>0'],
    // Orders that are accepted stay fast, because the queue is bounded.
    accepted_order_duration: ['p(95)<500'],
    'http_req_duration{name:health}': ['p(95)<200'],
    recovered_orders: ['rate==1'],
  },
};

export const setup = () => ({ token: login() });

const order = { productId: 1, quantity: 1 };

export function overload({ token }) {
  const res = createOrder(order, token, { responseCallback: http.expectedStatuses(201, 503), timeout: '5s' });
  cleanResponses.add(res.status === 201 || (res.status === 503 && res.headers['Retry-After'] !== undefined));
  if (res.status === 201) acceptedDuration.add(res.timings.duration);
  if (res.status === 503) rejectedOrders.add(1);
}

export function probe() {
  check(health(), { 'health: status 200 under stress': (r) => r.status === 200 });
  sleep(0.2);
}

export function recover({ token }) {
  recoveredOrders.add(createOrder(order, token).status === 201);
}

export const handleSummary = summaryFor('stress');
