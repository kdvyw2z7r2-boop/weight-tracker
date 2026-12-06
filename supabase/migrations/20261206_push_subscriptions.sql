-- Web Push : abonnements aux rappels de pesée + configuration lue depuis Vault.
-- Idempotent (IF NOT EXISTS / OR REPLACE / DROP POLICY IF EXISTS).
-- Le job pg_cron n'est PAS créé ici : voir supabase/migrations/README-push.md.

-- Extensions nécessaires au déclenchement périodique de l'Edge Function.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Identifiant de lien envoyé par l'app (en-tête x-user-id), cf. schema.sql.
create or replace function public.current_weight_user_id()
returns text
language sql
stable
as $$
  select nullif(
    coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-user-id',
    ''
  );
$$;

-- Un abonnement push par appareil (endpoint), rattaché à un utilisateur.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id text not null,
  p256dh text not null,
  auth text not null,
  tz text not null,
  schedule jsonb not null,
  enabled boolean not null default true,
  last_sent_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_by_link_id" on public.push_subscriptions;
create policy "push_subscriptions_by_link_id" on public.push_subscriptions
  for all to anon
  using (user_id = public.current_weight_user_id())
  with check (user_id = public.current_weight_user_id());

-- Configuration push (clés VAPID + secret du cron) lue depuis Vault, réservée au service_role.
-- Les secrets eux-mêmes sont créés hors migration (vault.create_secret), cf. README-push.md.
create or replace function public.get_push_config()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'vapid_public', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_public' limit 1),
    'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_private' limit 1),
    'vapid_subject', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_subject' limit 1),
    'cron_secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret' limit 1)
  );
$$;

revoke all on function public.get_push_config() from public, anon, authenticated;
grant execute on function public.get_push_config() to service_role;
