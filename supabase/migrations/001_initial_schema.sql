-- ==============================================================================
-- ClearLedger Expense Tracker — Supabase PostgreSQL Schema & Row Level Security
-- ==============================================================================
-- Every user-owned row includes `user_id` and is protected by strict RLS policies
-- scoped `TO authenticated` using `(select auth.uid())` for optimal query plans.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- Helper trigger function for updated_at
-- ------------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------------------------
-- 1. profiles
-- ------------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  email text not null,
  avatar_url text,
  auth_provider text not null default 'email',
  preferred_currency char(3) not null default 'USD' check (preferred_currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'UTC',
  opening_balance numeric(18, 4) not null default 0,
  opening_balance_currency char(3) not null default 'USD' check (opening_balance_currency ~ '^[A-Z]{3}$'),
  default_monthly_budget numeric(18, 4) check (default_monthly_budget is null or default_monthly_budget >= 0),
  default_monthly_budget_currency char(3) not null default 'USD' check (default_monthly_budget_currency ~ '^[A-Z]{3}$'),
  budget_alert_thresholds integer[] not null default array[75, 90, 100],
  budget_alerts_enabled boolean not null default false,
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Users can delete their own profile" on public.profiles;
create policy "Users can delete their own profile"
  on public.profiles for delete
  to authenticated
  using ((select auth.uid()) = id);

grant select, insert, update, delete on table public.profiles to authenticated;

-- ------------------------------------------------------------------------------
-- 2. categories
-- ------------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  transaction_type text not null check (transaction_type in ('expense', 'income')),
  icon_key text not null default 'tag',
  color_hex text not null default '#5B8CFF' check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_categories_user_type_name
  on public.categories (user_id, transaction_type, lower(name));

create index if not exists idx_categories_user_id
  on public.categories (user_id);

drop trigger if exists categories_updated_at on public.categories;
create trigger categories_updated_at
  before update on public.categories
  for each row execute function public.handle_updated_at();

alter table public.categories enable row level security;

drop policy if exists "Users can select their own categories" on public.categories;
create policy "Users can select their own categories"
  on public.categories for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own categories" on public.categories;
create policy "Users can insert their own categories"
  on public.categories for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own categories" on public.categories;
create policy "Users can update their own categories"
  on public.categories for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own categories" on public.categories;
create policy "Users can delete their own categories"
  on public.categories for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.categories to authenticated;

-- ------------------------------------------------------------------------------
-- 3. recurring_rules (created before transactions so FK can reference it)
-- ------------------------------------------------------------------------------
create table if not exists public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  transaction_type text not null check (transaction_type in ('expense', 'income')),
  category_id uuid not null references public.categories(id) on delete restrict,
  amount numeric(18, 4) not null check (amount > 0),
  currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  cadence text not null check (cadence in ('weekly', 'monthly', 'yearly')),
  next_due_date date not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recurring_rules_user_id
  on public.recurring_rules (user_id);

create index if not exists idx_recurring_rules_category_id
  on public.recurring_rules (category_id);

drop trigger if exists recurring_rules_updated_at on public.recurring_rules;
create trigger recurring_rules_updated_at
  before update on public.recurring_rules
  for each row execute function public.handle_updated_at();

alter table public.recurring_rules enable row level security;

drop policy if exists "Users can select their own recurring rules" on public.recurring_rules;
create policy "Users can select their own recurring rules"
  on public.recurring_rules for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own recurring rules" on public.recurring_rules;
create policy "Users can insert their own recurring rules"
  on public.recurring_rules for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own recurring rules" on public.recurring_rules;
create policy "Users can update their own recurring rules"
  on public.recurring_rules for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own recurring rules" on public.recurring_rules;
create policy "Users can delete their own recurring rules"
  on public.recurring_rules for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.recurring_rules to authenticated;

-- ------------------------------------------------------------------------------
-- 4. transactions
-- ------------------------------------------------------------------------------
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  transaction_type text not null check (transaction_type in ('expense', 'income')),
  category_id uuid not null references public.categories(id) on delete restrict,
  amount_original numeric(18, 4) not null check (amount_original > 0),
  currency_original char(3) not null check (currency_original ~ '^[A-Z]{3}$'),
  amount_base numeric(18, 4) not null check (amount_base > 0),
  base_currency char(3) not null check (base_currency ~ '^[A-Z]{3}$'),
  exchange_rate numeric(18, 8) not null default 1 check (exchange_rate > 0),
  exchange_rate_date date,
  exchange_rate_source text not null default 'identity'
    check (exchange_rate_source in ('identity', 'live', 'cached', 'historical', 'manual')),
  payment_method text not null default ''
    check (payment_method in ('', 'Cash', 'UPI', 'Card', 'Bank Transfer', 'Other')),
  transaction_date date not null,
  notes text not null default '' check (char_length(notes) <= 1000),
  recurring_rule_id uuid references public.recurring_rules(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_date
  on public.transactions (user_id, transaction_date desc);

create index if not exists idx_transactions_user_category
  on public.transactions (user_id, category_id);

create index if not exists idx_transactions_category_id
  on public.transactions (category_id);

create index if not exists idx_transactions_user_type_date
  on public.transactions (user_id, transaction_type, transaction_date desc);

create index if not exists idx_transactions_recurring_rule_id
  on public.transactions (recurring_rule_id)
  where recurring_rule_id is not null;

drop trigger if exists transactions_updated_at on public.transactions;
create trigger transactions_updated_at
  before update on public.transactions
  for each row execute function public.handle_updated_at();

-- Validate category ownership & matching transaction type before linking
create or replace function public.validate_transaction_category()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cat_owner uuid;
  cat_type text;
begin
  select user_id, transaction_type
    into cat_owner, cat_type
    from public.categories
   where id = new.category_id;

  if cat_owner is null or cat_owner <> new.user_id then
    raise exception 'Category does not belong to this user';
  end if;

  if cat_type <> new.transaction_type then
    raise exception 'Category type (%) does not match transaction type (%)', cat_type, new.transaction_type;
  end if;

  return new;
end;
$$;

drop trigger if exists transactions_validate_category on public.transactions;
create trigger transactions_validate_category
  before insert or update on public.transactions
  for each row execute function public.validate_transaction_category();

alter table public.transactions enable row level security;

drop policy if exists "Users can select their own transactions" on public.transactions;
create policy "Users can select their own transactions"
  on public.transactions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own transactions" on public.transactions;
create policy "Users can insert their own transactions"
  on public.transactions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own transactions" on public.transactions;
create policy "Users can update their own transactions"
  on public.transactions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own transactions" on public.transactions;
create policy "Users can delete their own transactions"
  on public.transactions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.transactions to authenticated;

-- ------------------------------------------------------------------------------
-- 5. budgets
-- ------------------------------------------------------------------------------
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key char(7) not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  category_id uuid references public.categories(id) on delete cascade,
  amount numeric(18, 4) not null check (amount > 0),
  currency_code char(3) not null check (currency_code ~ '^[A-Z]{3}$'),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_budgets_user_month_overall
  on public.budgets (user_id, month_key)
  where category_id is null;

create unique index if not exists idx_budgets_user_month_category
  on public.budgets (user_id, month_key, category_id)
  where category_id is not null;

create index if not exists idx_budgets_user_month
  on public.budgets (user_id, month_key);

create index if not exists idx_budgets_category_id
  on public.budgets (category_id)
  where category_id is not null;

drop trigger if exists budgets_updated_at on public.budgets;
create trigger budgets_updated_at
  before update on public.budgets
  for each row execute function public.handle_updated_at();

alter table public.budgets enable row level security;

drop policy if exists "Users can select their own budgets" on public.budgets;
create policy "Users can select their own budgets"
  on public.budgets for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own budgets" on public.budgets;
create policy "Users can insert their own budgets"
  on public.budgets for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own budgets" on public.budgets;
create policy "Users can update their own budgets"
  on public.budgets for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own budgets" on public.budgets;
create policy "Users can delete their own budgets"
  on public.budgets for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.budgets to authenticated;

-- ------------------------------------------------------------------------------
-- 6. exchange_rates (shared authenticated read-only cache)
-- ------------------------------------------------------------------------------
create table if not exists public.exchange_rates (
  base_currency char(3) not null check (base_currency ~ '^[A-Z]{3}$'),
  quote_currency char(3) not null check (quote_currency ~ '^[A-Z]{3}$'),
  rate numeric(18, 8) not null check (rate > 0),
  rate_date date not null,
  provider text not null default 'frankfurter',
  fetched_at timestamptz not null default now(),
  primary key (base_currency, quote_currency, rate_date)
);

alter table public.exchange_rates enable row level security;

drop policy if exists "Authenticated users can read exchange rates" on public.exchange_rates;
create policy "Authenticated users can read exchange rates"
  on public.exchange_rates for select
  to authenticated
  using (true);

grant select on table public.exchange_rates to authenticated;

-- ------------------------------------------------------------------------------
-- 7. Auto-create profile row on signup (Google OAuth & Email)
-- ------------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url, auth_provider)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(coalesce(new.email, ''), '@', 1)
    ),
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce(new.raw_app_meta_data ->> 'provider', 'email')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 8. RPC to safely delete the signed-in user's account
-- ------------------------------------------------------------------------------
create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke execute on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
