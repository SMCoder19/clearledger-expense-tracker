"""Postgres (Supabase) storage for the Streamlit app.

All tables live in a dedicated `clearledger` schema. Supabase's REST API only exposes
the `public` schema, so this data is reachable only through the database connection
string kept in Streamlit secrets. Every query is scoped by user_id.
"""

from __future__ import annotations

import json
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Iterator, Optional

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .constants import STARTER_CATEGORIES

SCHEMA_SQL = """
create schema if not exists clearledger;

create table if not exists clearledger.users (
  id uuid primary key,
  email text not null,
  password_hash text not null,
  display_name text not null default '',
  preferred_currency char(3) not null default 'USD',
  timezone text not null default 'UTC',
  opening_balance numeric(18,4) not null default 0,
  opening_balance_currency char(3) not null default 'USD',
  default_monthly_budget numeric(18,4) check (default_monthly_budget is null or default_monthly_budget >= 0),
  default_monthly_budget_currency char(3) not null default 'USD',
  budget_alert_thresholds integer[] not null default array[75,90,100],
  budget_alerts_enabled boolean not null default false,
  onboarding_completed boolean not null default false,
  failed_logins integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists users_email_lower on clearledger.users (lower(email));

create table if not exists clearledger.categories (
  id uuid primary key,
  user_id uuid not null references clearledger.users(id) on delete cascade,
  name text not null,
  transaction_type text not null check (transaction_type in ('expense','income')),
  icon_key text not null default 'tag',
  color_hex text not null default '#5B8CFF',
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists categories_user_type_name
  on clearledger.categories (user_id, transaction_type, lower(name));

create table if not exists clearledger.recurring_rules (
  id uuid primary key,
  user_id uuid not null references clearledger.users(id) on delete cascade,
  title text not null,
  transaction_type text not null check (transaction_type in ('expense','income')),
  category_id uuid not null references clearledger.categories(id) on delete cascade,
  amount numeric(18,4) not null check (amount > 0),
  currency_code char(3) not null,
  cadence text not null check (cadence in ('weekly','monthly','yearly')),
  next_due_date date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists recurring_rules_user on clearledger.recurring_rules (user_id);

create table if not exists clearledger.transactions (
  id uuid primary key,
  user_id uuid not null references clearledger.users(id) on delete cascade,
  title text not null,
  transaction_type text not null check (transaction_type in ('expense','income')),
  category_id uuid not null references clearledger.categories(id) on delete restrict,
  amount_original numeric(18,4) not null check (amount_original > 0),
  currency_original char(3) not null,
  amount_base numeric(18,4) not null check (amount_base > 0),
  base_currency char(3) not null,
  exchange_rate double precision not null default 1 check (exchange_rate > 0),
  exchange_rate_date date,
  exchange_rate_source text not null default 'identity'
    check (exchange_rate_source in ('identity','live','cached','historical','manual')),
  payment_method text not null default ''
    check (payment_method in ('','Cash','UPI','Card','Bank Transfer','Other')),
  transaction_date date not null,
  notes text not null default '',
  recurring_rule_id uuid references clearledger.recurring_rules(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists transactions_user_date on clearledger.transactions (user_id, transaction_date desc);

create table if not exists clearledger.budgets (
  id uuid primary key,
  user_id uuid not null references clearledger.users(id) on delete cascade,
  month_key text not null check (month_key ~ '^\\d{4}-(0[1-9]|1[0-2])$'),
  category_id uuid references clearledger.categories(id) on delete cascade,
  amount numeric(18,4) not null check (amount > 0),
  currency_code char(3) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists budgets_user_month_overall
  on clearledger.budgets (user_id, month_key) where category_id is null;

create table if not exists clearledger.exchange_rates (
  base_currency char(3) not null,
  quote_currency char(3) not null,
  rate double precision not null check (rate > 0),
  rate_date date not null,
  provider text not null default 'frankfurter',
  fetched_at timestamptz not null,
  primary key (base_currency, quote_currency, rate_date)
);
"""


def _clean(row: Optional[dict]) -> Optional[dict]:
    """Make rows plain Python: Decimal -> float, uuid/date -> str, char(3) trimmed."""
    if row is None:
        return None
    out: dict[str, Any] = {}
    for k, v in row.items():
        if isinstance(v, Decimal):
            v = float(v)
        elif isinstance(v, uuid.UUID):
            v = str(v)
        elif isinstance(v, date) and not isinstance(v, datetime):
            v = v.isoformat()
        elif isinstance(v, str) and k.endswith(("currency", "_code", "currency_original")):
            v = v.strip()
        out[k] = v
    return out


def _new_id() -> str:
    return str(uuid.uuid4())


class Store:
    def __init__(self, url: str, min_size: int = 1, max_size: int = 4):
        # prepare_threshold=None keeps this compatible with Supabase's pgbouncer poolers.
        self.pool = ConnectionPool(
            url,
            min_size=min_size,
            max_size=max_size,
            kwargs={"row_factory": dict_row, "prepare_threshold": None, "autocommit": False},
            open=True,
            check=ConnectionPool.check_connection,
        )
        self.init_schema()

    @contextmanager
    def tx(self) -> Iterator[Any]:
        with self.pool.connection() as conn:
            with conn.transaction():
                yield conn

    def _all(self, sql: str, params: tuple = ()) -> list[dict]:
        with self.tx() as c:
            return [_clean(r) for r in c.execute(sql, params).fetchall()]  # type: ignore[misc]

    def _one(self, sql: str, params: tuple = ()) -> Optional[dict]:
        with self.tx() as c:
            return _clean(c.execute(sql, params).fetchone())

    def _exec(self, sql: str, params: tuple = ()) -> int:
        with self.tx() as c:
            return c.execute(sql, params).rowcount

    def init_schema(self) -> None:
        with self.tx() as c:
            c.execute("select pg_advisory_xact_lock(4207731)")
            c.execute(SCHEMA_SQL)

    # ------------------------------------------------------------------ users
    def user_by_email(self, email: str) -> Optional[dict]:
        return self._one("select * from clearledger.users where lower(email) = lower(%s)", (email.strip(),))

    def user_by_id(self, user_id: str) -> Optional[dict]:
        return self._one("select * from clearledger.users where id = %s", (user_id,))

    def create_user(self, email: str, password_hash: str, display_name: str) -> dict:
        uid = _new_id()
        with self.tx() as c:
            c.execute(
                "insert into clearledger.users (id, email, password_hash, display_name) values (%s,%s,%s,%s)",
                (uid, email.strip().lower(), password_hash, display_name.strip()),
            )
            for name, ttype, icon, color in STARTER_CATEGORIES:
                c.execute(
                    "insert into clearledger.categories (id, user_id, name, transaction_type, icon_key, color_hex)"
                    " values (%s,%s,%s,%s,%s,%s) on conflict do nothing",
                    (_new_id(), uid, name, ttype, icon, color),
                )
        return self.user_by_id(uid)  # type: ignore[return-value]

    PROFILE_FIELDS = {
        "display_name", "preferred_currency", "timezone", "opening_balance", "opening_balance_currency",
        "default_monthly_budget", "default_monthly_budget_currency", "budget_alert_thresholds",
        "budget_alerts_enabled", "onboarding_completed", "password_hash", "failed_logins", "locked_until",
    }

    def update_user(self, user_id: str, **fields: Any) -> None:
        bad = set(fields) - self.PROFILE_FIELDS
        if bad:
            raise ValueError(f"Unknown profile fields: {bad}")
        if not fields:
            return
        cols = ", ".join(f"{k} = %s" for k in fields)
        self._exec(f"update clearledger.users set {cols}, updated_at = now() where id = %s",
                   (*fields.values(), user_id))

    def delete_user(self, user_id: str) -> None:
        with self.tx() as c:
            # transactions reference categories with RESTRICT, so remove them first.
            c.execute("delete from clearledger.transactions where user_id = %s", (user_id,))
            c.execute("delete from clearledger.users where id = %s", (user_id,))

    # ------------------------------------------------------------- categories
    def categories(self, user_id: str) -> list[dict]:
        return self._all(
            "select * from clearledger.categories where user_id = %s order by transaction_type, is_archived, name",
            (user_id,))

    def add_category(self, user_id: str, name: str, ttype: str, icon: str, color: str) -> None:
        self._exec(
            "insert into clearledger.categories (id, user_id, name, transaction_type, icon_key, color_hex)"
            " values (%s,%s,%s,%s,%s,%s)", (_new_id(), user_id, name.strip(), ttype, icon, color))

    def update_category(self, user_id: str, cat_id: str, name: str, icon: str, color: str, archived: bool) -> None:
        self._exec(
            "update clearledger.categories set name=%s, icon_key=%s, color_hex=%s, is_archived=%s, updated_at=now()"
            " where id=%s and user_id=%s", (name.strip(), icon, color, archived, cat_id, user_id))

    def category_usage(self, user_id: str, cat_id: str) -> int:
        row = self._one("select count(*) as n from clearledger.transactions where user_id=%s and category_id=%s",
                        (user_id, cat_id))
        return int(row["n"]) if row else 0

    def delete_category(self, user_id: str, cat_id: str) -> None:
        self._exec("delete from clearledger.categories where id=%s and user_id=%s", (cat_id, user_id))

    # ----------------------------------------------------------- transactions
    def transactions(self, user_id: str) -> list[dict]:
        return self._all(
            "select * from clearledger.transactions where user_id = %s order by transaction_date desc, created_at desc",
            (user_id,))

    def _check_category(self, c: Any, user_id: str, cat_id: str, ttype: str) -> None:
        cat = c.execute("select transaction_type from clearledger.categories where id=%s and user_id=%s",
                        (cat_id, user_id)).fetchone()
        if not cat:
            raise ValueError("Selected category does not exist.")
        if cat["transaction_type"] != ttype:
            raise ValueError("Selected category does not match transaction type.")

    def add_transaction(self, user_id: str, data: dict, cadence: Optional[str] = None,
                        next_due: Optional[str] = None) -> str:
        tid = _new_id()
        with self.tx() as c:
            self._check_category(c, user_id, data["category_id"], data["transaction_type"])
            rule_id = None
            if cadence:
                rule_id = _new_id()
                c.execute(
                    "insert into clearledger.recurring_rules (id, user_id, title, transaction_type, category_id,"
                    " amount, currency_code, cadence, next_due_date) values (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                    (rule_id, user_id, data["title"], data["transaction_type"], data["category_id"],
                     data["amount_original"], data["currency_original"], cadence, next_due))
            c.execute(
                "insert into clearledger.transactions (id, user_id, title, transaction_type, category_id,"
                " amount_original, currency_original, amount_base, base_currency, exchange_rate,"
                " exchange_rate_date, exchange_rate_source, payment_method, transaction_date, notes, recurring_rule_id)"
                " values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (tid, user_id, data["title"], data["transaction_type"], data["category_id"],
                 data["amount_original"], data["currency_original"], data["amount_base"], data["base_currency"],
                 data["exchange_rate"], data.get("exchange_rate_date"), data["exchange_rate_source"],
                 data.get("payment_method", ""), data["transaction_date"], data.get("notes", ""), rule_id))
        return tid

    def update_transaction(self, user_id: str, tx_id: str, data: dict) -> None:
        with self.tx() as c:
            self._check_category(c, user_id, data["category_id"], data["transaction_type"])
            c.execute(
                "update clearledger.transactions set title=%s, transaction_type=%s, category_id=%s,"
                " amount_original=%s, currency_original=%s, amount_base=%s, base_currency=%s, exchange_rate=%s,"
                " exchange_rate_date=%s, exchange_rate_source=%s, payment_method=%s, transaction_date=%s, notes=%s,"
                " updated_at=now() where id=%s and user_id=%s",
                (data["title"], data["transaction_type"], data["category_id"], data["amount_original"],
                 data["currency_original"], data["amount_base"], data["base_currency"], data["exchange_rate"],
                 data.get("exchange_rate_date"), data["exchange_rate_source"], data.get("payment_method", ""),
                 data["transaction_date"], data.get("notes", ""), tx_id, user_id))

    def delete_transaction(self, user_id: str, tx_id: str) -> None:
        self._exec("delete from clearledger.transactions where id=%s and user_id=%s", (tx_id, user_id))

    # --------------------------------------------------------- recurring rules
    def recurring_rules(self, user_id: str) -> list[dict]:
        return self._all("select * from clearledger.recurring_rules where user_id=%s order by created_at desc",
                         (user_id,))

    def delete_recurring_rule(self, user_id: str, rule_id: str) -> None:
        self._exec("delete from clearledger.recurring_rules where id=%s and user_id=%s", (rule_id, user_id))

    # ---------------------------------------------------------------- budgets
    def budgets(self, user_id: str) -> list[dict]:
        return self._all("select * from clearledger.budgets where user_id=%s order by month_key desc", (user_id,))

    def set_month_budget(self, user_id: str, mk: str, amount: float, cur: str) -> None:
        self._exec(
            "insert into clearledger.budgets (id, user_id, month_key, amount, currency_code) values (%s,%s,%s,%s,%s)"
            " on conflict (user_id, month_key) where category_id is null"
            " do update set amount=excluded.amount, currency_code=excluded.currency_code, updated_at=now()",
            (_new_id(), user_id, mk, amount, cur))

    def clear_month_budget(self, user_id: str, mk: str) -> None:
        self._exec("delete from clearledger.budgets where user_id=%s and month_key=%s and category_id is null",
                   (user_id, mk))

    # ---------------------------------------------------------- exchange rates
    def cached_usd_rates(self) -> list[dict]:
        return self._all(
            "select quote_currency, rate, rate_date, provider, fetched_at from clearledger.exchange_rates"
            " where base_currency='USD' and rate_date = (select max(rate_date) from clearledger.exchange_rates"
            " where base_currency='USD')")

    def save_usd_rates(self, rates: dict[str, float], rate_date: str) -> None:
        now = datetime.now(timezone.utc)
        with self.tx() as c:
            with c.cursor() as cur:
                cur.executemany(
                    "insert into clearledger.exchange_rates (base_currency, quote_currency, rate, rate_date, provider,"
                    " fetched_at) values ('USD', %s, %s, %s, 'frankfurter', %s)"
                    " on conflict (base_currency, quote_currency, rate_date)"
                    " do update set rate=excluded.rate, fetched_at=excluded.fetched_at",
                    [(code, rate, rate_date, now) for code, rate in rates.items()])

    # ------------------------------------------------------------------ backup
    def export_all(self, user_id: str) -> str:
        user = self.user_by_id(user_id) or {}
        profile = {k: v for k, v in user.items() if k not in ("password_hash", "failed_logins", "locked_until")}
        payload = {
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "app": "ClearLedger Expense Tracker",
            "schema_version": 1,
            "profile": profile,
            "categories": self.categories(user_id),
            "transactions": self.transactions(user_id),
            "budgets": self.budgets(user_id),
            "recurring_rules": self.recurring_rules(user_id),
        }
        return json.dumps(payload, indent=2, default=str)
