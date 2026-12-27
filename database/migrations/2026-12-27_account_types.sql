-- The types of account become a table the user can edit, instead of a fixed list.
-- Accounts get "tracks_return": their adjustments are gains or losses of an investment.
create table public.account_type (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null check (btrim(name) <> ''),
  color         text not null default '#3fa58a' check (color ~ '^#[0-9a-f]{6}$'),
  in_net_worth  boolean not null default true,
  sort_order    smallint not null default 1,
  created_at    timestamptz not null default now(),
  unique (user_id, name),
  unique (user_id, id)
);
alter table public.account_type enable row level security;
create policy owner_only on public.account_type for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on table public.account_type from anon;
grant select, insert, update, delete on table public.account_type to authenticated;

insert into public.account_type (user_id, name, color, in_net_worth, sort_order)
select u.user_id, t.* from (select distinct user_id from public.account) u
cross join (values ('Liquidità', '#3fa58a', true, 1), ('Riserva', '#c7943a', true, 2),
                   ('Investimenti', '#8a6bb0', true, 3), ('Previdenza', '#4a68a8', false, 4)) t (name, color, in_net_worth, sort_order);

alter table public.account add column account_type_id uuid, add column tracks_return boolean not null default false;
update public.account a set account_type_id = t.id from public.account_type t
where t.user_id = a.user_id and t.name = case a.account_group when 'Liquido' then 'Liquidità' when 'Emergenza' then 'Riserva' else 'Investimenti' end;
alter table public.account alter column account_type_id set not null,
  add foreign key (user_id, account_type_id) references public.account_type (user_id, id) on delete restrict;
create index on public.account (user_id, account_type_id);

-- The first balance of an account is money already there, not a gain.
alter table public.transaction add column is_opening boolean not null default false,
  add constraint transaction_opening check (not is_opening or kind = 'Rettifica');
update public.transaction t set is_opening = true
where t.kind = 'Rettifica'
  and not exists (select 1 from public.transaction o where o.account_id = t.account_id and (o.occurred_at, o.id) < (t.occurred_at, t.id))
  and not exists (select 1 from public.transfer o where t.account_id in (o.from_account_id, o.to_account_id) and o.occurred_at < t.occurred_at);

create or replace function public.create_starting_data()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.category) or exists (select 1 from public.account) then return; end if;
  insert into public.account_type (name, color, in_net_worth, sort_order) values
    ('Liquidità',    '#3fa58a', true,  1),
    ('Riserva',      '#c7943a', true,  2),
    ('Investimenti', '#8a6bb0', true,  3),
    ('Previdenza',   '#4a68a8', false, 4);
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
