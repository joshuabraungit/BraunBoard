-- Bots were typing strangers' emails into the sign-in form, so each one got an email from us.
-- The form now goes through a server check (src/lib/signin-guard.ts) that writes a row here
-- when a request passes. New email accounts can only be created if that row exists, so calling
-- Supabase directly with the public key doesn't get around the check. Google sign-in is untouched.
create table if not exists public.signin_requests (
  id bigint generated always as identity primary key,
  email text not null,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists signin_requests_email_idx on public.signin_requests (email, created_at desc);
create index if not exists signin_requests_created_idx on public.signin_requests (created_at desc);
alter table public.signin_requests enable row level security;
revoke all on public.signin_requests from anon, authenticated;

create or replace function public.require_signin_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.raw_app_meta_data->>'provider', 'email') = 'email'
     and new.email_confirmed_at is null
     and not exists (
       select 1 from public.signin_requests r
       where r.email = lower(new.email) and r.created_at > now() - interval '10 minutes'
     )
  then
    raise exception 'sign-in request not verified';
  end if;
  return new;
end $$;
revoke all on function public.require_signin_request() from public, anon, authenticated;

drop trigger if exists require_signin_request on auth.users;
create trigger require_signin_request before insert on auth.users
  for each row execute function public.require_signin_request();
