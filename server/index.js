import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  openDatabase,
  seedStarterCategories,
  serializeBudget,
  serializeCategory,
  serializeRecurringRule,
  serializeTransaction,
  serializeUser,
} from './db.js';
import {
  clearSessionCookie,
  extractSessionToken,
  generateOpaqueToken,
  getSessionExpiryIso,
  hashPassword,
  hashToken,
  setSessionCookie,
  verifyPassword,
} from './auth.js';
import { getExchangeRates } from './rates.js';
import {
  CADENCES,
  PAYMENT_METHODS,
  RATE_SOURCES,
  isValidColorHex,
  isValidCurrency,
  isValidDate,
  isValidEmail,
  isValidMonthKey,
  isValidPassword,
  roundForCurrency,
  sanitizeString,
  validatePositiveAmount,
} from './validation.js';

function computeNextDue(dateStr, cadence) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  if (cadence === 'weekly') {
    dt.setUTCDate(dt.getUTCDate() + 7);
  } else if (cadence === 'monthly') {
    const targetMonth = dt.getUTCMonth() + 1;
    dt.setUTCMonth(targetMonth);
    if (dt.getUTCMonth() !== targetMonth % 12) dt.setUTCDate(0);
  } else {
    dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  }
  return dt.toISOString().slice(0, 10);
}

export function createApp(options = {}) {
  const db = options.db ?? openDatabase(options.dbPath);
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  // Basic security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  function createSession(userId, res) {
    const token = generateOpaqueToken();
    const tokenHash = hashToken(token);
    const now = new Date().toISOString();
    const expiresAt = getSessionExpiryIso();
    db.prepare(
      'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    ).run(tokenHash, userId, expiresAt, now);
    setSessionCookie(res, token);
    return token;
  }

  function requireAuth(req, res, next) {
    const token = extractSessionToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const tokenHash = hashToken(token);
    const session = db
      .prepare('SELECT token_hash, user_id, expires_at FROM sessions WHERE token_hash = ?')
      .get(tokenHash);

    if (!session) {
      res.status(401).json({ error: 'Invalid or expired session.' });
      return;
    }

    if (new Date(session.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      clearSessionCookie(res);
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id);
    if (!userRow) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      res.status(401).json({ error: 'Account not found.' });
      return;
    }

    req.userRow = userRow;
    req.userId = userRow.id;
    req.sessionTokenHash = tokenHash;
    next();
  }

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'local-sqlite' });
  });

  // ---------------------------------------------------------------------------
  // Authentication
  // ---------------------------------------------------------------------------
  app.post('/api/auth/signup', (req, res) => {
    const email = sanitizeString(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName = sanitizeString(req.body?.display_name, 80) || email.split('@')[0] || 'User';
    const timezone = sanitizeString(req.body?.timezone, 64) || 'UTC';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    if (!isValidPassword(password)) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    db.prepare(
      `INSERT INTO users
         (id, email, password_hash, display_name, auth_provider, preferred_currency, timezone,
          opening_balance, opening_balance_currency, theme, onboarding_completed, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'email', 'USD', ?, 0, 'USD', 'dark', 0, ?, ?)`,
    ).run(id, email, passwordHash, displayName, timezone, now, now);

    seedStarterCategories(db, id);
    const token = createSession(id, res);
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    res.status(201).json({ user: serializeUser(row), token: options.exposeToken ? token : undefined });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = sanitizeString(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const userRow = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email);
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    const token = createSession(userRow.id, res);
    res.json({ user: serializeUser(userRow), token: options.exposeToken ? token : undefined });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractSessionToken(req);
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    }
    clearSessionCookie(res);
    res.status(204).end();
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: serializeUser(req.userRow) });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const email = sanitizeString(req.body?.email, 254).toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    // In local mode no SMTP server is configured, so explain safely without leaking user existence
    res.json({
      message:
        'Password reset emails require an email provider (configured automatically in Supabase mode). If you run this app locally, update your password while signed in under Settings → Account.',
    });
  });

  app.post('/api/auth/change-password', requireAuth, (req, res) => {
    const currentPassword =
      typeof req.body?.current_password === 'string' ? req.body.current_password : '';
    const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

    if (!verifyPassword(currentPassword, req.userRow.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (!isValidPassword(newPassword)) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword),
      now,
      req.userId,
    );
    // Invalidate other sessions for security
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(
      req.userId,
      req.sessionTokenHash,
    );
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Profile & Account
  // ---------------------------------------------------------------------------
  app.patch('/api/profile', requireAuth, (req, res) => {
    const body = req.body ?? {};
    const updates = [];
    const params = [];

    if (body.display_name !== undefined) {
      const name = sanitizeString(body.display_name, 80);
      if (!name) {
        res.status(400).json({ error: 'Display name cannot be empty.' });
        return;
      }
      updates.push('display_name = ?');
      params.push(name);
    }

    if (body.avatar_url !== undefined) {
      if (body.avatar_url === null || body.avatar_url === '') {
        updates.push('avatar_url = NULL');
      } else if (
        typeof body.avatar_url === 'string' &&
        /^https?:\/\//i.test(body.avatar_url.trim()) &&
        body.avatar_url.length <= 500
      ) {
        updates.push('avatar_url = ?');
        params.push(body.avatar_url.trim());
      } else {
        res.status(400).json({ error: 'Avatar URL must be a valid http(s) URL.' });
        return;
      }
    }

    if (body.preferred_currency !== undefined) {
      const curr = String(body.preferred_currency).toUpperCase();
      if (!isValidCurrency(curr)) {
        res.status(400).json({ error: 'Unsupported currency code.' });
        return;
      }
      updates.push('preferred_currency = ?');
      params.push(curr);
    }

    if (body.timezone !== undefined) {
      const tz = sanitizeString(body.timezone, 64);
      if (!tz) {
        res.status(400).json({ error: 'Invalid timezone.' });
        return;
      }
      updates.push('timezone = ?');
      params.push(tz);
    }

    if (body.opening_balance !== undefined) {
      const bal = Number(body.opening_balance);
      if (!Number.isFinite(bal) || Math.abs(bal) > 999_999_999_999) {
        res.status(400).json({ error: 'Opening balance must be a valid finite number.' });
        return;
      }
      updates.push('opening_balance = ?');
      params.push(bal);
    }

    if (body.opening_balance_currency !== undefined) {
      const curr = String(body.opening_balance_currency).toUpperCase();
      if (!isValidCurrency(curr)) {
        res.status(400).json({ error: 'Unsupported opening balance currency.' });
        return;
      }
      updates.push('opening_balance_currency = ?');
      params.push(curr);
    }

    if (body.default_monthly_budget !== undefined) {
      if (body.default_monthly_budget === null) {
        updates.push('default_monthly_budget = NULL');
      } else {
        const b = Number(body.default_monthly_budget);
        if (!Number.isFinite(b) || b < 0 || b > 999_999_999_999) {
          res.status(400).json({ error: 'Default monthly budget must be zero or positive.' });
          return;
        }
        updates.push('default_monthly_budget = ?');
        params.push(b);
      }
    }

    if (body.default_monthly_budget_currency !== undefined) {
      const curr = String(body.default_monthly_budget_currency).toUpperCase();
      if (!isValidCurrency(curr)) {
        res.status(400).json({ error: 'Unsupported default budget currency.' });
        return;
      }
      updates.push('default_monthly_budget_currency = ?');
      params.push(curr);
    }

    if (body.budget_alert_thresholds !== undefined) {
      if (Array.isArray(body.budget_alert_thresholds)) {
        const clean = body.budget_alert_thresholds
          .map(Number)
          .filter((n) => Number.isFinite(n) && n > 0 && n <= 200);
        updates.push('budget_alert_thresholds = ?');
        params.push(JSON.stringify([...new Set(clean)].sort((a, b) => a - b)));
      }
    }

    if (body.budget_alerts_enabled !== undefined) {
      updates.push('budget_alerts_enabled = ?');
      params.push(body.budget_alerts_enabled ? 1 : 0);
    }

    if (body.theme !== undefined) {
      if (body.theme !== 'dark' && body.theme !== 'light') {
        res.status(400).json({ error: 'Theme must be dark or light.' });
        return;
      }
      updates.push('theme = ?');
      params.push(body.theme);
    }

    if (body.onboarding_completed !== undefined) {
      updates.push('onboarding_completed = ?');
      params.push(body.onboarding_completed ? 1 : 0);
    }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      params.push(new Date().toISOString());
      params.push(req.userId);
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId);
    res.json({ user: serializeUser(updated) });
  });

  app.delete('/api/account', requireAuth, (req, res) => {
    if (req.body?.confirmation !== 'DELETE') {
      res.status(400).json({ error: 'Type DELETE to confirm permanent account deletion.' });
      return;
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(req.userId);
    clearSessionCookie(res);
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // Categories
  // ---------------------------------------------------------------------------
  app.get('/api/categories', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        'SELECT * FROM categories WHERE user_id = ? ORDER BY transaction_type ASC, is_archived ASC, lower(name) ASC',
      )
      .all(req.userId);
    res.json({ categories: rows.map(serializeCategory) });
  });

  app.post('/api/categories', requireAuth, (req, res) => {
    const name = sanitizeString(req.body?.name, 60);
    const type = req.body?.transaction_type;
    const iconKey = sanitizeString(req.body?.icon_key, 40) || 'tag';
    const colorHex = req.body?.color_hex || '#5B8CFF';

    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    if (type !== 'expense' && type !== 'income') {
      res.status(400).json({ error: 'Transaction type must be expense or income.' });
      return;
    }
    if (!isValidColorHex(colorHex)) {
      res.status(400).json({ error: 'Color must be a valid 6-digit hex code.' });
      return;
    }

    const dup = db
      .prepare(
        'SELECT id FROM categories WHERE user_id = ? AND transaction_type = ? AND lower(name) = lower(?)',
      )
      .get(req.userId, type, name);
    if (dup) {
      res.status(409).json({ error: `A ${type} category named "${name}" already exists.` });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO categories
         (id, user_id, name, transaction_type, icon_key, color_hex, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(id, req.userId, name, type, iconKey, colorHex, now, now);

    const row = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    res.status(201).json({ category: serializeCategory(row) });
  });

  app.patch('/api/categories/:id', requireAuth, (req, res) => {
    const existing = db
      .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.userId);
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    const name = req.body?.name !== undefined ? sanitizeString(req.body.name, 60) : existing.name;
    const iconKey =
      req.body?.icon_key !== undefined ? sanitizeString(req.body.icon_key, 40) : existing.icon_key;
    const colorHex = req.body?.color_hex !== undefined ? req.body.color_hex : existing.color_hex;
    const isArchived =
      req.body?.is_archived !== undefined ? (req.body.is_archived ? 1 : 0) : existing.is_archived;

    if (!name) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    if (!isValidColorHex(colorHex)) {
      res.status(400).json({ error: 'Color must be a valid 6-digit hex code.' });
      return;
    }

    const dup = db
      .prepare(
        'SELECT id FROM categories WHERE user_id = ? AND transaction_type = ? AND lower(name) = lower(?) AND id <> ?',
      )
      .get(req.userId, existing.transaction_type, name, existing.id);
    if (dup) {
      res.status(409).json({ error: `A category named "${name}" already exists.` });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE categories SET name = ?, icon_key = ?, color_hex = ?, is_archived = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    ).run(name, iconKey || 'tag', colorHex, isArchived, now, existing.id, req.userId);

    const updated = db.prepare('SELECT * FROM categories WHERE id = ?').get(existing.id);
    res.json({ category: serializeCategory(updated) });
  });

  app.delete('/api/categories/:id', requireAuth, (req, res) => {
    const existing = db
      .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.userId);
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const txCount = db
      .prepare('SELECT COUNT(*) as cnt FROM transactions WHERE category_id = ? AND user_id = ?')
      .get(existing.id, req.userId);
    if (txCount.cnt > 0) {
      res.status(409).json({
        error:
          'This category has historical transactions and cannot be deleted. Archive it instead so history remains intact.',
      });
      return;
    }
    db.prepare('DELETE FROM categories WHERE id = ? AND user_id = ?').run(existing.id, req.userId);
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // Transactions
  // ---------------------------------------------------------------------------
  app.get('/api/transactions', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        'SELECT * FROM transactions WHERE user_id = ? ORDER BY transaction_date DESC, created_at DESC',
      )
      .all(req.userId);
    res.json({ transactions: rows.map(serializeTransaction) });
  });

  app.post('/api/transactions', requireAuth, async (req, res) => {
    const body = req.body ?? {};
    const title = sanitizeString(body.title, 140);
    const type = body.transaction_type;
    const categoryId = typeof body.category_id === 'string' ? body.category_id : '';
    const currencyOrig = String(body.currency_original || req.userRow.preferred_currency).toUpperCase();
    const baseCurrency = req.userRow.preferred_currency.toUpperCase();
    const txDate = typeof body.transaction_date === 'string' ? body.transaction_date : '';
    const paymentMethod = typeof body.payment_method === 'string' ? body.payment_method : '';
    const notes = typeof body.notes === 'string' ? body.notes.slice(0, 1000).trim() : '';

    if (!title) {
      res.status(400).json({ error: 'Title is required.' });
      return;
    }
    if (type !== 'expense' && type !== 'income') {
      res.status(400).json({ error: 'Transaction type must be expense or income.' });
      return;
    }
    if (!isValidCurrency(currencyOrig)) {
      res.status(400).json({ error: 'Unsupported currency code.' });
      return;
    }
    const amtCheck = validatePositiveAmount(Number(body.amount_original), currencyOrig);
    if (!amtCheck.valid) {
      res.status(400).json({ error: amtCheck.error });
      return;
    }
    if (!isValidDate(txDate)) {
      res.status(400).json({ error: 'Enter a valid transaction date (YYYY-MM-DD).' });
      return;
    }
    if (!PAYMENT_METHODS.has(paymentMethod)) {
      res.status(400).json({ error: 'Invalid payment method.' });
      return;
    }

    // Enforce category ownership and matching transaction type server-side
    const cat = db
      .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
      .get(categoryId, req.userId);
    if (!cat) {
      res.status(400).json({ error: 'Selected category does not exist.' });
      return;
    }
    if (cat.transaction_type !== type) {
      res.status(400).json({ error: 'Selected category does not match transaction type.' });
      return;
    }

    let exchangeRate = 1;
    let rateDate = null;
    let rateSource = 'identity';

    if (currencyOrig !== baseCurrency) {
      if (body.exchange_rate !== undefined && body.exchange_rate !== null) {
        const r = Number(body.exchange_rate);
        if (!Number.isFinite(r) || r <= 0 || r > 1_000_000) {
          res.status(400).json({ error: 'Exchange rate must be a positive number.' });
          return;
        }
        exchangeRate = r;
        rateSource = RATE_SOURCES.has(body.exchange_rate_source)
          ? body.exchange_rate_source
          : 'manual';
        rateDate = isValidDate(body.exchange_rate_date) ? body.exchange_rate_date : txDate;
      } else {
        const bundle = await getExchangeRates(db, currencyOrig);
        const fetched = bundle.rates[baseCurrency];
        if (!fetched || fetched <= 0) {
          res.status(400).json({ error: `Exchange rate unavailable for ${currencyOrig} to ${baseCurrency}.` });
          return;
        }
        exchangeRate = fetched;
        rateSource = bundle.source === 'live' ? 'live' : 'cached';
        rateDate = bundle.rate_date === 'reference' ? txDate : bundle.rate_date;
      }
    }

    const amountBase = roundForCurrency(amtCheck.value * exchangeRate, baseCurrency);
    const now = new Date().toISOString();

    // Optional recurring rule (never creates duplicate entries silently)
    let recurringRule = null;
    if (body.recurring_cadence && CADENCES.has(body.recurring_cadence)) {
      const ruleId = crypto.randomUUID();
      const nextDue = computeNextDue(txDate, body.recurring_cadence);
      db.prepare(
        `INSERT INTO recurring_rules
           (id, user_id, title, transaction_type, category_id, amount, currency_code, cadence, next_due_date, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(
        ruleId,
        req.userId,
        title,
        type,
        cat.id,
        amtCheck.value,
        currencyOrig,
        body.recurring_cadence,
        nextDue,
        now,
        now,
      );
      recurringRule = serializeRecurringRule(
        db.prepare('SELECT * FROM recurring_rules WHERE id = ?').get(ruleId),
      );
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO transactions
         (id, user_id, title, transaction_type, category_id, amount_original, currency_original,
          amount_base, base_currency, exchange_rate, exchange_rate_date, exchange_rate_source,
          payment_method, transaction_date, notes, recurring_rule_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.userId,
      title,
      type,
      cat.id,
      amtCheck.value,
      currencyOrig,
      amountBase,
      baseCurrency,
      exchangeRate,
      rateDate,
      rateSource,
      paymentMethod,
      txDate,
      notes,
      recurringRule?.id ?? null,
      now,
      now,
    );

    const row = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
    res.status(201).json({
      transaction: serializeTransaction(row),
      recurringRule: recurringRule ?? undefined,
    });
  });

  app.patch('/api/transactions/:id', requireAuth, async (req, res) => {
    const existing = db
      .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.userId);
    if (!existing) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }

    const body = req.body ?? {};
    const title = body.title !== undefined ? sanitizeString(body.title, 140) : existing.title;
    const type = body.transaction_type !== undefined ? body.transaction_type : existing.transaction_type;
    const categoryId = body.category_id !== undefined ? body.category_id : existing.category_id;
    const currencyOrig =
      body.currency_original !== undefined
        ? String(body.currency_original).toUpperCase()
        : existing.currency_original;
    const txDate =
      body.transaction_date !== undefined ? body.transaction_date : existing.transaction_date;
    const paymentMethod =
      body.payment_method !== undefined ? body.payment_method : existing.payment_method;
    const notes =
      body.notes !== undefined
        ? typeof body.notes === 'string'
          ? body.notes.slice(0, 1000).trim()
          : existing.notes
        : existing.notes;
    const rawAmount =
      body.amount_original !== undefined ? Number(body.amount_original) : Number(existing.amount_original);

    if (!title) {
      res.status(400).json({ error: 'Title is required.' });
      return;
    }
    if (type !== 'expense' && type !== 'income') {
      res.status(400).json({ error: 'Transaction type must be expense or income.' });
      return;
    }
    if (!isValidCurrency(currencyOrig)) {
      res.status(400).json({ error: 'Unsupported currency code.' });
      return;
    }
    const amtCheck = validatePositiveAmount(rawAmount, currencyOrig);
    if (!amtCheck.valid) {
      res.status(400).json({ error: amtCheck.error });
      return;
    }
    if (!isValidDate(txDate)) {
      res.status(400).json({ error: 'Enter a valid transaction date (YYYY-MM-DD).' });
      return;
    }
    if (!PAYMENT_METHODS.has(paymentMethod)) {
      res.status(400).json({ error: 'Invalid payment method.' });
      return;
    }

    const cat = db
      .prepare('SELECT * FROM categories WHERE id = ? AND user_id = ?')
      .get(categoryId, req.userId);
    if (!cat || cat.transaction_type !== type) {
      res.status(400).json({ error: 'Category does not belong to you or match transaction type.' });
      return;
    }

    const baseCurrency = req.userRow.preferred_currency.toUpperCase();
    let exchangeRate = Number(existing.exchange_rate);
    let rateSource = existing.exchange_rate_source;
    let rateDate = existing.exchange_rate_date;

    if (currencyOrig === baseCurrency) {
      exchangeRate = 1;
      rateSource = 'identity';
      rateDate = null;
    } else if (body.exchange_rate !== undefined && body.exchange_rate !== null) {
      const r = Number(body.exchange_rate);
      if (!Number.isFinite(r) || r <= 0 || r > 1_000_000) {
        res.status(400).json({ error: 'Exchange rate must be a positive number.' });
        return;
      }
      exchangeRate = r;
      rateSource = RATE_SOURCES.has(body.exchange_rate_source)
        ? body.exchange_rate_source
        : 'manual';
      rateDate = isValidDate(body.exchange_rate_date) ? body.exchange_rate_date : txDate;
    } else if (currencyOrig !== existing.currency_original) {
      const bundle = await getExchangeRates(db, currencyOrig);
      exchangeRate = bundle.rates[baseCurrency] ?? 1;
      rateSource = bundle.source === 'live' ? 'live' : 'cached';
      rateDate = bundle.rate_date === 'reference' ? txDate : bundle.rate_date;
    }

    const amountBase = roundForCurrency(amtCheck.value * exchangeRate, baseCurrency);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE transactions
       SET title = ?, transaction_type = ?, category_id = ?, amount_original = ?,
           currency_original = ?, amount_base = ?, base_currency = ?,
           exchange_rate = ?, exchange_rate_date = ?, exchange_rate_source = ?,
           payment_method = ?, transaction_date = ?, notes = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(
      title,
      type,
      cat.id,
      amtCheck.value,
      currencyOrig,
      amountBase,
      baseCurrency,
      exchangeRate,
      rateDate,
      rateSource,
      paymentMethod,
      txDate,
      notes,
      now,
      existing.id,
      req.userId,
    );

    const updated = db.prepare('SELECT * FROM transactions WHERE id = ?').get(existing.id);
    res.json({ transaction: serializeTransaction(updated) });
  });

  app.delete('/api/transactions/:id', requireAuth, (req, res) => {
    const info = db
      .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // Budgets
  // ---------------------------------------------------------------------------
  app.get('/api/budgets', requireAuth, (req, res) => {
    const rows = db
      .prepare('SELECT * FROM budgets WHERE user_id = ? ORDER BY month_key DESC')
      .all(req.userId);
    res.json({ budgets: rows.map(serializeBudget) });
  });

  app.put('/api/budgets', requireAuth, (req, res) => {
    const monthKey = typeof req.body?.month_key === 'string' ? req.body.month_key : '';
    const currencyCode = String(
      req.body?.currency_code || req.userRow.preferred_currency,
    ).toUpperCase();
    const isDefault = req.body?.is_default ? 1 : 0;

    if (!isValidMonthKey(monthKey)) {
      res.status(400).json({ error: 'Invalid month format (expected YYYY-MM).' });
      return;
    }
    if (!isValidCurrency(currencyCode)) {
      res.status(400).json({ error: 'Unsupported currency code.' });
      return;
    }
    const amtCheck = validatePositiveAmount(Number(req.body?.amount), currencyCode);
    if (!amtCheck.valid) {
      res.status(400).json({ error: amtCheck.error });
      return;
    }

    const now = new Date().toISOString();
    const existing = db
      .prepare(
        'SELECT id FROM budgets WHERE user_id = ? AND month_key = ? AND category_id IS NULL',
      )
      .get(req.userId, monthKey);

    let budgetId;
    if (existing) {
      budgetId = existing.id;
      db.prepare(
        'UPDATE budgets SET amount = ?, currency_code = ?, is_default = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      ).run(amtCheck.value, currencyCode, isDefault, now, budgetId, req.userId);
    } else {
      budgetId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO budgets (id, user_id, month_key, category_id, amount, currency_code, is_default, created_at, updated_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
      ).run(budgetId, req.userId, monthKey, amtCheck.value, currencyCode, isDefault, now, now);
    }

    if (isDefault) {
      db.prepare(
        'UPDATE users SET default_monthly_budget = ?, default_monthly_budget_currency = ?, updated_at = ? WHERE id = ?',
      ).run(amtCheck.value, currencyCode, now, req.userId);
    }

    const saved = db.prepare('SELECT * FROM budgets WHERE id = ?').get(budgetId);
    res.json({ budget: serializeBudget(saved) });
  });

  app.delete('/api/budgets/:id', requireAuth, (req, res) => {
    const info = db
      .prepare('DELETE FROM budgets WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Budget not found.' });
      return;
    }
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // Recurring Rules
  // ---------------------------------------------------------------------------
  app.get('/api/recurring-rules', requireAuth, (req, res) => {
    const rows = db
      .prepare('SELECT * FROM recurring_rules WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.userId);
    res.json({ rules: rows.map(serializeRecurringRule) });
  });

  app.delete('/api/recurring-rules/:id', requireAuth, (req, res) => {
    const info = db
      .prepare('DELETE FROM recurring_rules WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.userId);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Recurring rule not found.' });
      return;
    }
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // Exchange Rates
  // ---------------------------------------------------------------------------
  app.get('/api/rates', requireAuth, async (req, res) => {
    const base = typeof req.query.base === 'string' ? req.query.base.toUpperCase() : 'USD';
    const refresh = req.query.refresh === '1';
    if (!isValidCurrency(base)) {
      res.status(400).json({ error: 'Unsupported base currency.' });
      return;
    }
    const bundle = await getExchangeRates(db, base, refresh);
    res.json(bundle);
  });

  // Serve built static assets in production
  const distDir = path.join(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, db };
}

// Run standalone when invoked directly
const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const port = Number(process.env.PORT || 3001);
  // Bind to localhost by default; hosts like Render set HOST=0.0.0.0.
  const host = process.env.HOST || '127.0.0.1';
  const { app } = createApp();
  app.listen(port, host, () => {
    console.log(`ClearLedger API server listening on http://${host}:${port}`);
  });
}
