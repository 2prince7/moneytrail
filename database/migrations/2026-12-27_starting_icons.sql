-- New users start with the icons and colors of js/choices.js instead of emoji.
create or replace function public.create_starting_data()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.category) or exists (select 1 from public.account) then return; end if;
  insert into public.account (name) values ('Contanti');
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
