import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createApp } from '../server/index.js';

let server;
let baseUrl;

beforeAll(async () => {
  const { app } = createApp({ dbPath: ':memory:', exposeToken: true });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
});

async function api(path, opts = {}, token) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

describe('API auth, isolation, validation, and CRUD', () => {
  let tokenA;
  let tokenB;
  let catExpenseA;
  let txIdA;

  it('rejects unauthenticated requests', async () => {
    const res = await api('/api/transactions');
    expect(res.status).toBe(401);
  });

  it('signs up two separate users with starter categories', async () => {
    const a = await api('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alice@example.com',
        password: 'strongpassword1',
        display_name: 'Alice',
      }),
    });
    expect(a.status).toBe(201);
    tokenA = a.json.token;

    const b = await api('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: 'bob@example.com',
        password: 'strongpassword2',
        display_name: 'Bob',
      }),
    });
    expect(b.status).toBe(201);
    tokenB = b.json.token;

    const catsA = await api('/api/categories', {}, tokenA);
    expect(catsA.status).toBe(200);
    expect(catsA.json.categories.length).toBeGreaterThanOrEqual(10);
    catExpenseA = catsA.json.categories.find((c) => c.transaction_type === 'expense').id;
  });

  it('rejects wrong password on login', async () => {
    const bad = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@example.com', password: 'wrongpassword' }),
    });
    expect(bad.status).toBe(401);
  });

  it('enforces server-side validation and category ownership', async () => {
    // Reject negative amount
    const neg = await api(
      '/api/transactions',
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Bad',
          transaction_type: 'expense',
          category_id: catExpenseA,
          amount_original: -10,
          currency_original: 'USD',
          transaction_date: '2026-12-10',
        }),
      },
      tokenA,
    );
    expect(neg.status).toBe(400);

    // Bob cannot link Alice's category
    const cross = await api(
      '/api/transactions',
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Sneaky',
          transaction_type: 'expense',
          category_id: catExpenseA,
          amount_original: 10,
          currency_original: 'USD',
          transaction_date: '2026-12-10',
        }),
      },
      tokenB,
    );
    expect(cross.status).toBe(400);
  });

  it('creates, updates, isolates, and deletes transactions cleanly', async () => {
    const created = await api(
      '/api/transactions',
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Coffee',
          transaction_type: 'expense',
          category_id: catExpenseA,
          amount_original: 4.5,
          currency_original: 'USD',
          transaction_date: '2026-12-10',
          payment_method: 'Card',
          notes: 'Latte',
          recurring_cadence: 'weekly',
        }),
      },
      tokenA,
    );
    expect(created.status).toBe(201);
    txIdA = created.json.transaction.id;
    expect(created.json.recurringRule).toBeDefined();

    // Bob cannot see or delete Alice's transaction
    const listB = await api('/api/transactions', {}, tokenB);
    expect(listB.json.transactions).toHaveLength(0);
    const delByB = await api(`/api/transactions/${txIdA}`, { method: 'DELETE' }, tokenB);
    expect(delByB.status).toBe(404);

    // Alice can update and delete
    const updated = await api(
      `/api/transactions/${txIdA}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ amount_original: 6.25, title: 'Coffee & Pastry' }),
      },
      tokenA,
    );
    expect(updated.status).toBe(200);
    expect(updated.json.transaction.amount_original).toBe(6.25);

    // Cannot hard-delete category with historical transactions
    const delCat = await api(`/api/categories/${catExpenseA}`, { method: 'DELETE' }, tokenA);
    expect(delCat.status).toBe(409);

    const delTx = await api(`/api/transactions/${txIdA}`, { method: 'DELETE' }, tokenA);
    expect(delTx.status).toBe(204);
  });

  it('upserts and isolates monthly budgets', async () => {
    const put1 = await api(
      '/api/budgets',
      {
        method: 'PUT',
        body: JSON.stringify({ month_key: '2026-12', amount: 1500, currency_code: 'USD' }),
      },
      tokenA,
    );
    expect(put1.status).toBe(200);

    const put2 = await api(
      '/api/budgets',
      {
        method: 'PUT',
        body: JSON.stringify({
          month_key: '2026-12',
          amount: 1800,
          currency_code: 'USD',
          is_default: true,
        }),
      },
      tokenA,
    );
    expect(put2.json.budget.amount).toBe(1800);

    const listB = await api('/api/budgets', {}, tokenB);
    expect(listB.json.budgets).toHaveLength(0);
  });

  it('requires explicit DELETE confirmation to delete account', async () => {
    const bad = await api(
      '/api/account',
      { method: 'DELETE', body: JSON.stringify({ confirmation: 'NO' }) },
      tokenB,
    );
    expect(bad.status).toBe(400);

    const ok = await api(
      '/api/account',
      { method: 'DELETE', body: JSON.stringify({ confirmation: 'DELETE' }) },
      tokenB,
    );
    expect(ok.status).toBe(204);

    const me = await api('/api/auth/me', {}, tokenB);
    expect(me.status).toBe(401);
  });
});
