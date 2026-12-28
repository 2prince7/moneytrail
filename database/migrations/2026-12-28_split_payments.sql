-- One expense paid with two accounts: one transaction for each account, joined by split_id.
-- Accounts of vouchers (e.g. meal vouchers) know the value of one of them.
alter table public.account add column voucher_value numeric(6,2) check (voucher_value > 0);
alter table public.transaction add column split_id uuid,
  add constraint transaction_split check (split_id is null or kind = 'Spesa');
create index on public.transaction (user_id, split_id) where split_id is not null;
