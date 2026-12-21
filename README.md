# ClearLedger — Personal Finance & Expense Tracker

A responsive, secure, dark-themed personal finance application built with **React + TypeScript + Vite + Tailwind CSS + Recharts**, with a **dual-mode backend** supporting both:

1. **Local SQLite Mode (Default — Zero External Keys)**: Built-in Node.js Express REST API with `node:sqlite`, `scrypt` password hashing, opaque SHA-256-hashed HttpOnly session cookies, strict per-user query isolation, and cached live exchange rates from Frankfurter/ECB.
2. **Supabase Cloud Mode (Production Ready)**: Drop-in Supabase Auth (including Google OAuth), PostgreSQL relational schema, triggers, and Row Level Security (`supabase/migrations/001_initial_schema.sql`).

---

## Architecture Map

```
├── server/
│   ├── index.js              # Express REST API server (all queries scoped by user_id)
│   ├── db.js                 # SQLite schema (node:sqlite), WAL mode, FK constraints
│   ├── auth.js               # scrypt password hashing, opaque session cookies
│   ├── rates.js              # Frankfurter/ECB live rates + SQLite cache + fallback
│   ├── validation.js         # Server-side input validation & precision checks
│   ├── starterCategories.js  # Editable starter categories (Appendix A)
│   └── dev.js                # Starts API server + Vite dev server together
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql  # Complete PostgreSQL schema + RLS + triggers
├── src/
│   ├── lib/
│   │   ├── currencies.ts     # ISO 4217 catalog (28 currencies with minor units)
│   │   ├── money.ts          # Decimal-safe minor-unit arithmetic & multi-currency conversion
│   │   ├── dates.ts          # Timezone-aware month boundaries & elapsed days
│   │   ├── calculations.ts   # Income/expense totals, total balance, budget status, series
│   │   ├── insights.ts       # Factual observations, zero-baseline safe comparisons
│   │   ├── csv.ts            # Formula-safe CSV export & JSON backup
│   │   ├── validation.ts     # Client-side validation mirroring server
│   │   └── dataProvider.ts   # Dual-mode adapter (LocalApiProvider / SupabaseProvider)
│   ├── context/              # AuthContext, DataContext, ThemeContext, ToastContext
│   ├── components/           # AppShell, Sidebar, Header, MobileNav, UI & Transaction modals
│   └── pages/                # Auth, Onboarding, Dashboard, DailyLog, Transactions,
│                             # Insights, Budget, Settings
└── tests/                    # Unit & API integration tests (Vitest)
```

---

## Quick Start (Local SQLite Mode)

Requires **Node.js 22+** (built-in `node:sqlite`).

```bash
npm install
npm run dev
```

- Frontend runs at `http://localhost:5173`
- API server runs at `http://127.0.0.1:3001` (proxied automatically via `/api`)
- Local database persists automatically in `./data/expense-tracker.db`

### Production Build & Run

```bash
npm run build
npm start
```

When `dist/` exists, the Express server serves both the REST API and the built SPA at `http://127.0.0.1:3001`.

---

## Streamlit Edition (Python + Supabase Postgres)

`streamlit_app.py` and the `clearledger/` package are a Python rewrite of the app for Streamlit Community Cloud. It has the same features: accounts, daily log, transactions with filters and CSV export, monthly and default budgets with alerts, insights, multiple currencies with Frankfurter (ECB) rates, categories and JSON backup. Data is stored in Supabase Postgres, in its own `clearledger` schema, which the app creates on first start.

**Run locally**

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .streamlit/secrets.toml.example .streamlit/secrets.toml   # then paste your DATABASE_URL
.venv/bin/streamlit run streamlit_app.py
```

**Deploy to Streamlit Community Cloud**

1. In Supabase, open your project → **Connect** and copy the **Session pooler** connection string. Put your database password into it.
2. At share.streamlit.io choose **Create app → Deploy a public app from GitHub**. Pick this repo, branch `main` and file `streamlit_app.py`. Under **Advanced settings** choose Python 3.12, and paste the secret:
   `DATABASE_URL = "postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"`
3. Deploy. Each push to `main` redeploys automatically.

Use the session pooler string, not the "direct connection" one. Streamlit Cloud has no IPv6, and Supabase direct connections are IPv6-only.

**Tests:** `pip install pytest pgserver && pytest tests_py`. This starts a temporary local Postgres, or uses `TEST_DATABASE_URL` if you set it.

Signing in lasts for the browser session. Refreshing the page asks you to sign in again.

## Deploying to Render

`render.yaml` defines one Node web service that serves both the API and the built app. Its SQLite database sits on a 1 GB persistent disk at `/var/data`, which needs a paid Render plan.

1. In Render, choose **New → Blueprint** and pick this repository.
2. Apply the blueprint. Render installs, builds (`npm run build`) and starts (`npm start`) the app, and checks `/api/health`.
3. Every push to `main` redeploys automatically.

## Switching to Supabase Cloud Mode (Optional)

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Run the SQL migration in [001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) via the Supabase SQL Editor or `supabase db push`.
3. (Optional) Enable Google OAuth under **Authentication → Providers → Google** in Supabase.
4. Copy `.env.example` to `.env.local` and set:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
   ```
   > **Security**: Never place a `service_role` key in any `VITE_` variable or client-side code.
5. Restart `npm run dev` (or rebuild for production). The app automatically switches to `SupabaseProvider`.

---

## Environment Variables

See `.env.example` for all supported options:

| Variable | Purpose | Default |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Enables Supabase mode when set with anon key | _(empty — local mode)_ |
| `VITE_SUPABASE_ANON_KEY` | Public Supabase anon key (safe for browser with RLS) | _(empty)_ |
| `PORT` | Local API server port | `3001` |
| `DATABASE_PATH` | SQLite database file location | `./data/expense-tracker.db` |
| `ALLOWED_ORIGINS` | Allowed CORS origins for local API | `http://localhost:5173,http://127.0.0.1:5173` |
| `EXCHANGE_RATE_API_URL` | Exchange rate endpoint (`disabled` for offline only) | `https://api.frankfurter.app` |

---

## Multi-Currency Behavior & Exchange Rates

- Every transaction preserves `amount_original` and `currency_original` permanently — original entries are never silently overwritten.
- Foreign-currency entries store `amount_base`, `base_currency`, `exchange_rate`, `exchange_rate_date`, and `exchange_rate_source` (`live`, `cached`, `historical`, `manual`, or `identity`).
- Live rates are fetched from the free, keyless [Frankfurter API](https://www.frankfurter.app/) (European Central Bank reference data) and cached in SQLite for 6 hours. Only the base currency query parameter is sent — **no user financial amounts, account details, or personal data ever leave your server**.
- When offline or when `EXCHANGE_RATE_API_URL=disabled`, cached rates or the built-in reference table are used and clearly labeled in the UI. Users can also enter a custom manual exchange rate per transaction.

---

## Scripts & Testing

```bash
npm run typecheck   # TypeScript strict type checking
npm test            # Run all unit & API integration tests (Vitest)
npm run build       # Type-check + production Vite build
```

---

## Key Features Implemented

- **Auth & Onboarding**: Email/password signup & login, password visibility toggle, forgot-password flow, Google OAuth (Supabase mode), searchable currency onboarding, optional opening balance & default monthly budget.
- **Dashboard**: Live monthly income/expenses, Budget Remaining, all-time Total Balance, month selector with future-month notice, Daily/Weekly Recharts bar chart, Budget progress bar, recent transactions, empty states.
- **Daily Log**: Fast validated income/expense entry form, multi-currency conversion preview with manual override, optional payment method/notes/recurring schedule rule, day snapshot.
- **Transactions**: Debounced search, multi-filters (date range, category, type, payment method), active filter chips, sorting, grouping by day/month, pagination, responsive table/mobile cards, detail/edit/delete modals, formula-safe CSV export respecting active filters.
- **Insights**: Highest spending category, average daily spending (elapsed vs full-month toggle), category donut chart + accessible legend, 6-month income/expense trend, category comparison table, neutral factual observations with clickable filter links (never computes % from zero baseline).
- **Budget Page**: Dedicated planning view synced with Dashboard calculations, copy previous month's budget, default recurring budget, On Track / Near Limit / Over Budget badges, opt-in 75%/90%/100% alert thresholds, 6-month budget vs actual chart.
- **Settings**: Profile & timezone, preferred currency & rate refresh, default budget shortcut, full Category CRUD (add, rename, recolor, icon picker, archive/restore), Dark/Light theme toggle (dark default), CSV/JSON exports, password update, sign-out & double-confirm account deletion.
