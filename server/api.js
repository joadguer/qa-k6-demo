// Local shop API used as the system under test. No dependencies, all data in memory.
//
// Orders go through a fixed pool of workers, so the API has a known capacity:
//   ORDER_WORKERS / ORDER_MS = 20 / 40 ms = about 500 orders per second.
// When the waiting queue is full it sheds load with 503 instead of slowing down forever.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = Number(process.env.PORT ?? 3000);
const ORDER_WORKERS = 20;
const ORDER_MS = 40;
const MAX_QUEUE = 100;

// Fault injection, used by scripts/verify-gates.js to prove the thresholds can fail.
const FAULT_SLOW_MS = Number(process.env.FAULT_SLOW_MS ?? 0);
const FAULT_ERROR_EVERY = Number(process.env.FAULT_ERROR_EVERY ?? 0);

const products = [
  { id: 1, name: 'Keyboard', priceCents: 4999 },
  { id: 2, name: 'Mouse', priceCents: 1999 },
  { id: 3, name: 'Monitor', priceCents: 18950 },
  { id: 4, name: 'USB-C cable', priceCents: 899 },
];
const tokens = new Set();
const orders = new Map();

let busy = 0;
const queue = [];

async function acquireWorker() {
  if (busy < ORDER_WORKERS) {
    busy += 1;
    return true;
  }
  if (queue.length >= MAX_QUEUE) return false;
  await new Promise((resolve) => queue.push(resolve));
  return true;
}

function releaseWorker() {
  const next = queue.shift();
  if (next) next(); // hand the worker straight to the next request in line
  else busy -= 1;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const isAuthorized = (req) => tokens.has((req.headers.authorization ?? '').replace('Bearer ', ''));

async function createOrder(req, res) {
  if (!isAuthorized(req)) return send(res, 401, { error: 'UNAUTHORIZED' });

  const body = await readJson(req);
  const product = products.find((p) => p.id === body?.productId);
  const validQuantity = Number.isInteger(body?.quantity) && body.quantity >= 1 && body.quantity <= 100;
  if (!product || !validQuantity) return send(res, 400, { error: 'INVALID_ORDER' });

  if (!(await acquireWorker())) return send(res, 503, { error: 'OVERLOADED' }, { 'Retry-After': '1' });
  try {
    await sleep(ORDER_MS);
    const order = {
      id: randomUUID(),
      productId: product.id,
      quantity: body.quantity,
      totalCents: product.priceCents * body.quantity,
    };
    orders.set(order.id, order);
    return send(res, 201, order);
  } finally {
    releaseWorker();
  }
}

let shopRequests = 0;

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');
  const route = `${req.method} ${pathname}`;

  if (route === 'GET /health') return send(res, 200, { status: 'UP' });
  if (route === 'POST /login') {
    const body = await readJson(req);
    if (body?.username !== 'demo' || body?.password !== 'demo') return send(res, 401, { error: 'BAD_CREDENTIALS' });
    const token = randomUUID();
    tokens.add(token);
    return send(res, 200, { token });
  }

  shopRequests += 1;
  if (FAULT_ERROR_EVERY && shopRequests % FAULT_ERROR_EVERY === 0) return send(res, 500, { error: 'INJECTED' });
  if (FAULT_SLOW_MS) await sleep(FAULT_SLOW_MS);

  if (route === 'GET /products') {
    await sleep(10);
    return send(res, 200, products);
  }
  if (route === 'POST /orders') return createOrder(req, res);
  if (req.method === 'GET' && pathname.startsWith('/orders/')) {
    if (!isAuthorized(req)) return send(res, 401, { error: 'UNAUTHORIZED' });
    const order = orders.get(pathname.slice('/orders/'.length));
    return order ? send(res, 200, order) : send(res, 404, { error: 'NOT_FOUND' });
  }
  return send(res, 404, { error: 'NOT_FOUND' });
}

const server = createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) send(res, 500, { error: 'INTERNAL' });
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`listening on http://127.0.0.1:${server.address().port}`);
});
