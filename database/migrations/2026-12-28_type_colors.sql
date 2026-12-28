-- Types of account in shades of the green of the app.
update public.account_type set color = case color when '#3fa58a' then '#176b51' when '#c7943a' then '#9ad3bd' when '#8a6bb0' then '#4aa98a' when '#4a68a8' then '#2c7f8c' else color end;
alter table public.account_type alter column color set default '#176b51';

create or replace function public.create_starting_data()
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
