import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { STARTER_CATEGORIES } from './starterCategories.js';

export function openDatabase(dbPath) {
  const resolved = dbPath || process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'expense-tracker.db');
  const dir = path.dirname(resolved);
  if (resolved !== ':memory:' && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolved !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  initSchema(db);
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'email',
      preferred_currency TEXT NOT NULL DEFAULT 'USD',
      timezone TEXT NOT NULL DEFAULT 'UTC',
      opening_balance REAL NOT NULL DEFAULT 0,
      opening_balance_currency TEXT NOT NULL DEFAULT 'USD',
      default_monthly_budget REAL,
      default_monthly_budget_currency TEXT NOT NULL DEFAULT 'USD',
      budget_alert_thresholds TEXT NOT NULL DEFAULT '[75,90,100]',
      budget_alerts_enabled INTEGER NOT NULL DEFAULT 0,
      theme TEXT NOT NULL DEFAULT 'dark',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('expense', 'income')),
      icon_key TEXT NOT NULL DEFAULT 'tag',
      color_hex TEXT NOT NULL DEFAULT '#5B8CFF',
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_user_type_name
      ON categories(user_id, transaction_type, lower(name));
    CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);

    CREATE TABLE IF NOT EXISTS recurring_rules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('expense', 'income')),
      category_id TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      currency_code TEXT NOT NULL,
      cadence TEXT NOT NULL CHECK (cadence IN ('weekly', 'monthly', 'yearly')),
      next_due_date TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_recurring_rules_user_id ON recurring_rules(user_id);

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('expense', 'income')),
      category_id TEXT NOT NULL,
      amount_original REAL NOT NULL CHECK (amount_original > 0),
      currency_original TEXT NOT NULL,
      amount_base REAL NOT NULL CHECK (amount_base > 0),
      base_currency TEXT NOT NULL,
      exchange_rate REAL NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
      exchange_rate_date TEXT,
      exchange_rate_source TEXT NOT NULL DEFAULT 'identity'
        CHECK (exchange_rate_source IN ('identity', 'live', 'cached', 'historical', 'manual')),
      payment_method TEXT NOT NULL DEFAULT ''
        CHECK (payment_method IN ('', 'Cash', 'UPI', 'Card', 'Bank Transfer', 'Other')),
      transaction_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      recurring_rule_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_user_date
      ON transactions(user_id, transaction_date DESC);
    CREATE INDEX IF NOT EXISTS idx_transactions_user_category
      ON transactions(user_id, category_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_user_type_date
      ON transactions(user_id, transaction_type, transaction_date DESC);

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      month_key TEXT NOT NULL,
      category_id TEXT,
      amount REAL NOT NULL CHECK (amount > 0),
      currency_code TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_user_month_overall
      ON budgets(user_id, month_key)
      WHERE category_id IS NULL;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_user_month_category
      ON budgets(user_id, month_key, category_id)
      WHERE category_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS exchange_rates (
      base_currency TEXT NOT NULL,
      quote_currency TEXT NOT NULL,
      rate REAL NOT NULL CHECK (rate > 0),
      rate_date TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'frankfurter',
      fetched_at TEXT NOT NULL,
      PRIMARY KEY (base_currency, quote_currency, rate_date)
    );
  `);
}

export function seedStarterCategories(db, userId) {
  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO categories
      (id, user_id, name, transaction_type, icon_key, color_hex, is_archived, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
  `);
  for (const cat of STARTER_CATEGORIES) {
    insert.run(
      crypto.randomUUID(),
      userId,
      cat.name,
      cat.transaction_type,
      cat.icon_key,
      cat.color_hex,
      now,
      now,
    );
  }
}

export function serializeUser(row) {
  if (!row) return null;
  let thresholds = [75, 90, 100];
  try {
    const parsed = JSON.parse(row.budget_alert_thresholds);
    if (Array.isArray(parsed)) thresholds = parsed.filter((n) => typeof n === 'number');
  } catch {
    // default
  }
  return {
    id: row.id,
    display_name: row.display_name,
    email: row.email,
    avatar_url: row.avatar_url ?? null,
    auth_provider: row.auth_provider,
    preferred_currency: row.preferred_currency,
    timezone: row.timezone,
    opening_balance: Number(row.opening_balance ?? 0),
    opening_balance_currency: row.opening_balance_currency ?? row.preferred_currency,
    default_monthly_budget:
      row.default_monthly_budget === null || row.default_monthly_budget === undefined
        ? null
        : Number(row.default_monthly_budget),
    default_monthly_budget_currency:
      row.default_monthly_budget_currency ?? row.preferred_currency,
    budget_alert_thresholds: thresholds,
    budget_alerts_enabled: Boolean(row.budget_alerts_enabled),
    theme: row.theme === 'light' ? 'light' : 'dark',
    onboarding_completed: Boolean(row.onboarding_completed),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function serializeCategory(row) {
  return {
    ...row,
    is_archived: Boolean(row.is_archived),
  };
}

export function serializeBudget(row) {
  return {
    ...row,
    amount: Number(row.amount),
    is_default: Boolean(row.is_default),
  };
}

export function serializeTransaction(row) {
  return {
    ...row,
    amount_original: Number(row.amount_original),
    amount_base: Number(row.amount_base),
    exchange_rate: Number(row.exchange_rate),
  };
}

export function serializeRecurringRule(row) {
  return {
    ...row,
    amount: Number(row.amount),
    active: Boolean(row.active),
  };
}
