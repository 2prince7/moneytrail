-- An expense paid at once can cover several months: the analysis can spread it over them.
alter table public.transaction add column covers_months smallint,
  add constraint transaction_covers_months check (covers_months is null or (kind = 'Spesa' and covers_months between 2 and 120));
alter table public.recurring_transaction add column covers_months smallint,
  add constraint recurring_covers_months check (covers_months is null or (amount < 0 and covers_months between 2 and 120));

create or replace function public.advance_recurring(p_id uuid, p_date date, p_add boolean)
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
    insert into public.transaction (account_id, category_id, recurring_transaction_id, kind, title, amount, covers_months, occurred_at)
    values (r.account_id, r.category_id, r.id,
            case when r.amount < 0 then 'Spesa' else 'Entrata' end::public.transaction_kind,
            r.title, r.amount, r.covers_months, (r.next_date + time '12:00') at time zone 'Europe/Rome');
  end if;

  step := case r.unit
    when 'Giorno' then interval '1 day' when 'Settimana' then interval '1 week'
    when 'Mese' then interval '1 month' else interval '1 year' end * r.every;
  while (r.start_date + step * n)::date <= r.next_date loop n := n + 1; end loop;
  update public.recurring_transaction set next_date = (r.start_date + step * n)::date where id = r.id;
end;
$$;
