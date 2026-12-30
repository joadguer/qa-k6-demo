import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';

// The `name` tag groups requests by endpoint, so each one can have its own threshold.
const params = (name, token) => ({
  tags: { name },
  headers: {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
});

export const health = () => http.get(`${BASE_URL}/health`, params('health'));
export const listProducts = () => http.get(`${BASE_URL}/products`, params('list-products'));
export const getOrder = (id, token) => http.get(`${BASE_URL}/orders/${id}`, params('get-order', token));
export const createOrder = (order, token, extra = {}) =>
  http.post(`${BASE_URL}/orders`, JSON.stringify(order), { ...params('create-order', token), ...extra });

/** Logs in once; call it from setup() and share the token with every VU. */
export function login() {
  const res = http.post(`${BASE_URL}/login`, JSON.stringify({ username: 'demo', password: 'demo' }), params('login'));
  if (res.status !== 200) throw new Error(`Login failed with status ${res.status}`);
  return res.json('token');
}

const pick = (items) => items[Math.floor(Math.random() * items.length)];

export function browse() {
  const res = listProducts();
  check(res, {
    'products: status 200': (r) => r.status === 200,
    'products: list is not empty': (r) => r.status === 200 && r.json().length > 0,
  });
  return res.status === 200 ? res.json() : [];
}

/** Full purchase: list products, order one, read the order back. */
export function purchase(token) {
  const products = browse();
  if (products.length === 0) return;

  const product = pick(products);
  const quantity = 1 + Math.floor(Math.random() * 5);
  const created = createOrder({ productId: product.id, quantity }, token);
  const ok = check(created, {
    'order: status 201': (r) => r.status === 201,
    'order: total is price x quantity': (r) => r.status === 201 && r.json('totalCents') === product.priceCents * quantity,
  });
  if (!ok) return;

  const id = created.json('id');
  check(getOrder(id, token), {
    'order: can be read back': (r) => r.status === 200 && r.json('id') === id,
  });
}
