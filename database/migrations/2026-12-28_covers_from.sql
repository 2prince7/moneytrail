-- The months an expense covers can start before or after the month of the payment.
alter table public.transaction add column covers_from smallint not null default 0 check (covers_from between -3 and 3);
alter table public.recurring_transaction add column covers_from smallint not null default 0 check (covers_from between -3 and 3);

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
