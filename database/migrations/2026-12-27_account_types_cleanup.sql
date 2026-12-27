-- Run after the app that reads account_type is online: the old list is no longer used.
alter table public.account drop column account_group;
drop type public.account_group;
