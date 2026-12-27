-- A pension fund is fed by the payroll: no transfer explains the contributions.
-- The user writes their total together with the value, and the return is the difference.
alter table public.account add column indirect_deposits boolean not null default false,
  add column contributions_updated_at timestamptz;
alter table public.transaction add column is_contribution boolean not null default false,
  add constraint transaction_contribution check (not is_contribution or (kind = 'Rettifica' and not is_opening));
