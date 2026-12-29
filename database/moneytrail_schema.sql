-- =====================================================================
--  Moneytrail — personal finance web app — Supabase schema
--  Source of truth for the structure: moneytrail_schema.dbml
--
--  Already installed on the Supabase project "moneytrail": do not run it
--  again. Later changes go in database/migrations/.
--
--  CONTENTS
--  1. Enums      3. Row Level Security    5. Functions for the app
--  2. Tables     4. Grants
-- =====================================================================


-- =====================================================================
--  1. ENUMS — fixed lists, values in Italian
-- =====================================================================

create type public.transaction_kind as enum ('Spesa', 'Entrata', 'Rettifica');
create type public.recurrence_unit as enum ('Giorno', 'Settimana', 'Mese', 'Anno');


-- =====================================================================
--  2. TABLES
--  References always carry user_id too, so a row can never point to
--  something that belongs to another user.
-- =====================================================================

-- What an account is for: cash, reserve, investments and so on. Edited by the user.
create table public.account_type (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null check (btrim(name) <> ''),
  color         text not null default '#176b51' check (color ~ '^#[0-9a-f]{6}$'),
  in_net_worth  boolean not null default true,              -- false = kept apart, e.g. a pension fund
  sort_order    smallint not null default 1,
  created_at    timestamptz not null default now(),
  unique (user_id, name),
  unique (user_id, id)
);

create table public.account (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (btrim(name) <> ''),
  account_type_id  uuid not null,
  tracks_return  boolean not null default false,            -- true = adjustments are gains or losses, not corrections
  indirect_deposits  boolean not null default false,        -- true = money arrives without a transfer, e.g. from the payroll: its total is written by hand with the value
  contributions_updated_at  timestamptz,                    -- when that total was last written
  voucher_value  numeric(6,2) check (voucher_value > 0),     -- set = account of vouchers, e.g. meal vouchers: value of one of them
  color          text not null default '#0f5a43' check (color ~ '^#[0-9a-f]{6}$'),
  sort_order     smallint not null default 1,
  archived_at    timestamptz,                               -- NULL = active; set = hidden when adding
  created_at     timestamptz not null default now(),
  unique (user_id, name),
  unique (user_id, id),
  foreign key (user_id, account_type_id) references public.account_type (user_id, id) on delete restrict
);
create index on public.account (user_id, account_type_id);

-- Categories and subcategories. One level only: checked by the trigger below.
create table public.category (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id    uuid,                                        -- NULL = main category
  name         text not null check (btrim(name) <> ''),
  is_income    boolean not null default false,              -- offered for income instead of expenses
  color        text not null default '#0f5a43' check (color ~ '^#[0-9a-f]{6}$'),
  icon         text,                                        -- name from js/choices.js
  sort_order   smallint not null default 1,
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (user_id, id),
  unique nulls not distinct (user_id, parent_id, name),
  foreign key (user_id, parent_id) references public.category (user_id, id) on delete restrict,
  constraint category_not_its_own_parent check (parent_id <> id)
);
create index on public.category (user_id, parent_id);

create table public.recurring_transaction (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id   uuid not null,
  category_id  uuid not null,
  title        text,
  amount       numeric(12,2) not null check (amount <> 0),  -- negative = expense
  every        smallint not null default 1 check (every between 1 and 99),
  unit         public.recurrence_unit not null default 'Mese',
  start_date   date not null,                               -- dates are always counted from here, so the 31st stays the 31st
  next_date    date not null,                               -- next occurrence to confirm
  covers_months smallint,                                   -- written by the app from every and unit: 12 when paid once a year. Copied to every occurrence, see transaction
  covers_from   smallint not null default 0 check (covers_from between -3 and 3),
  archived_at  timestamptz,                                 -- set = ended
  created_at   timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, account_id)  references public.account (user_id, id)  on delete restrict,
  foreign key (user_id, category_id) references public.category (user_id, id) on delete restrict,
  constraint recurring_next_after_start check (next_date >= start_date),
  constraint recurring_covers_months check (covers_months is null or (amount < 0 and covers_months between 2 and 120))
);
create index on public.recurring_transaction (user_id, account_id);
create index on public.recurring_transaction (user_id, category_id);

create table public.transaction (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id                uuid not null,
  category_id               uuid,                           -- category or subcategory; NULL only for Rettifica
  recurring_transaction_id  uuid,
  kind                      public.transaction_kind not null,
  title                     text,
  amount                    numeric(12,2) not null,         -- signed: negative = money out
  note                      text,
  is_opening                boolean not null default false, -- first balance of an account: money already there, not a gain
  is_contribution           boolean not null default false, -- paid in by the payroll: money put in, not a gain
  covers_months             smallint,                       -- expense paid at once for several months, e.g. 6 for an insurance
  covers_from               smallint not null default 0 check (covers_from between -3 and 3), -- first covered month, counted from the payment: 1 = the month after
  split_id                  uuid,                           -- expense paid with two accounts: one row for each, with the same split_id
  occurred_at               timestamptz not null default now(),
  created_at                timestamptz not null default now(),
  foreign key (user_id, account_id)  references public.account (user_id, id)  on delete restrict,
  foreign key (user_id, category_id) references public.category (user_id, id) on delete restrict,
  foreign key (user_id, recurring_transaction_id) references public.recurring_transaction (user_id, id) on delete restrict,
  constraint transaction_sign check (
    (kind = 'Spesa' and amount < 0) or (kind = 'Entrata' and amount > 0) or (kind = 'Rettifica' and amount <> 0)),
  constraint transaction_category check ((category_id is null) = (kind = 'Rettifica')),
  constraint transaction_opening check (not is_opening or kind = 'Rettifica'),
  constraint transaction_contribution check (not is_contribution or (kind = 'Rettifica' and not is_opening)),
  constraint transaction_covers_months check (covers_months is null or (kind = 'Spesa' and covers_months between 2 and 120)),
  constraint transaction_split check (split_id is null or kind = 'Spesa')
);
create index on public.transaction (user_id, split_id) where split_id is not null;
create index on public.transaction (user_id, occurred_at desc);
create index on public.transaction (user_id, account_id);
create index on public.transaction (user_id, category_id);
create index on public.transaction (user_id, recurring_transaction_id);

-- One row per transfer: it moves money between accounts, it is never an expense.
create table public.transfer (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_account_id  uuid not null,
  to_account_id    uuid not null,
  title            text,
  amount           numeric(12,2) not null check (amount > 0),
  received_amount  numeric(12,2),                           -- only when a different amount arrives, e.g. 49 out and 50 in
  note             text,
  occurred_at      timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  foreign key (user_id, from_account_id) references public.account (user_id, id) on delete restrict,
  foreign key (user_id, to_account_id)   references public.account (user_id, id) on delete restrict,
  constraint transfer_received_amount check (received_amount > 0 and received_amount <> amount),
  constraint transfer_two_accounts check (from_account_id <> to_account_id)
);
create index on public.transfer (user_id, occurred_at desc);
create index on public.transfer (user_id, from_account_id);
create index on public.transfer (user_id, to_account_id);

-- A subcategory cannot have subcategories.
create function public.category_check_level()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is not null and (
    exists (select 1 from public.category where id = new.parent_id and parent_id is not null)
    or exists (select 1 from public.category where parent_id = new.id)
  ) then
    raise exception 'A subcategory cannot have subcategories';
  end if;
  return new;
end;
$$;

create trigger category_check_level
before insert or update of parent_id on public.category
for each row execute function public.category_check_level();


-- =====================================================================
--  3. ROW LEVEL SECURITY — each user sees and changes only their rows
--  4. GRANTS — which roles can reach the tables through the Data API
-- =====================================================================

do $$
declare
  t text;
begin
  foreach t in array array['account_type', 'account', 'category', 'recurring_transaction', 'transaction', 'transfer'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy owner_only on public.%I for all to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  end loop;
end $$;

revoke execute on function public.category_check_level() from public, anon, authenticated;


-- =====================================================================
--  5. FUNCTIONS FOR THE APP
--  They run with the caller's rights, so RLS still applies.
-- =====================================================================

-- ---------------------------------------------------------------------
--  advance_recurring(id, expected date, add)
--  Confirms (p_add = true) or skips (false) the next occurrence, then
--  moves next_date forward. p_date is the date shown on screen: if it was
--  already handled, e.g. by a second tap, nothing happens.
--  App: supabase.rpc('advance_recurring', { p_id, p_date, p_add })
-- ---------------------------------------------------------------------
create function public.advance_recurring(p_id uuid, p_date date, p_add boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  r public.recurring_transaction;
  step interval;
  n integer := 1;
begin
  select * into r from public.recurring_transaction
  where id = p_id and next_date = p_date and archived_at is null
  for update;
  if not found then return; end if;

  if p_add then
    insert into public.transaction (account_id, category_id, recurring_transaction_id, kind, title, amount, covers_months, covers_from, occurred_at)
    values (r.account_id, r.category_id, r.id,
            case when r.amount < 0 then 'Spesa' else 'Entrata' end::public.transaction_kind,
            r.title, r.amount, r.covers_months, r.covers_from, (r.next_date + time '12:00') at time zone 'Europe/Rome');
  end if;

  step := case r.unit
    when 'Giorno' then interval '1 day' when 'Settimana' then interval '1 week'
    when 'Mese' then interval '1 month' else interval '1 year' end * r.every;
  while (r.start_date + step * n)::date <= r.next_date loop n := n + 1; end loop;
  update public.recurring_transaction set next_date = (r.start_date + step * n)::date where id = r.id;
end;
$$;

-- ---------------------------------------------------------------------
--  create_starting_data()
--  First login of a new user: the types of account, one account and the basic categories.
--  Does nothing if the user already has categories.
-- ---------------------------------------------------------------------
create function public.create_starting_data()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.category) or exists (select 1 from public.account) then return; end if;
  insert into public.account_type (name, color, in_net_worth, sort_order) values
    ('Liquidità',    '#176b51', true,  1),
    ('Riserva',      '#9ad3bd', true,  2),
    ('Investimenti', '#4aa98a', true,  3),
    ('Previdenza',   '#2c7f8c', false, 4);
  insert into public.account (name, account_type_id)
    select 'Contanti', id from public.account_type where name = 'Liquidità';
  insert into public.category (name, icon, color, is_income, sort_order) values
    ('Spesa',         'shopping-cart', '#6f9a5f', false, 1),
    ('Ristoranti',    'utensils',      '#c4623f', false, 2),
    ('Casa',          'house',         '#8b6b55', false, 3),
    ('Trasporti',     'car',           '#4a68a8', false, 4),
    ('Shopping',      'shopping-bag',  '#c27a93', false, 5),
    ('Svago',         'film',          '#8a6bb0', false, 6),
    ('Salute',        'heart-pulse',   '#b9505a', false, 7),
    ('Viaggi',        'plane',         '#4b93b5', false, 8),
    ('Altro',         'package',       '#6b7772', false, 9),
    ('Stipendio',     'briefcase',     '#0f5a43', true, 10),
    ('Altre entrate', 'coins',         '#3fa58a', true, 11);
end;
$$;

revoke execute on function public.advance_recurring(uuid, date, boolean) from public, anon;
revoke execute on function public.create_starting_data() from public, anon;
grant execute on function public.advance_recurring(uuid, date, boolean) to authenticated;
grant execute on function public.create_starting_data() to authenticated;
