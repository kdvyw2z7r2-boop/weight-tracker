# Rappels de pesée Web Push — mise en place

Les rappels partent même quand l'app est fermée : l'app enregistre l'abonnement push de chaque
appareil dans `public.push_subscriptions`, et un job `pg_cron` appelle toutes les 15 minutes l'Edge
Function `send-weigh-in-reminders`, qui envoie les notifications dues (jour prévu, heure passée,
pas encore pesé, pas déjà envoyé aujourd'hui).

## 1. Migration

Exécuter `20261206_push_subscriptions.sql` (idempotent). Elle crée la table, la RLS, active
`pg_cron` / `pg_net` et la fonction `public.get_push_config()` (lecture Vault, `service_role` uniquement).

## 2. Secrets (Supabase Vault)

Les secrets ne sont pas dans le dépôt. Les créer une fois dans Vault :

```sql
select vault.create_secret('<clé publique VAPID>', 'push_vapid_public');
select vault.create_secret('<clé privée VAPID>', 'push_vapid_private');
select vault.create_secret('mailto:toi@example.com', 'push_vapid_subject');
select vault.create_secret('<secret aléatoire long>', 'push_cron_secret');
```

La clé publique doit correspondre à `VAPID_PUBLIC_KEY` de `src/lib/push.js` (ou `VITE_VAPID_PUBLIC_KEY`).
Repli optionnel si Vault renvoie `null` : variables d'environnement de la fonction `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_CRON_SECRET`.

## 3. Edge Function

Déployer `supabase/functions/send-weigh-in-reminders` **sans vérification JWT** (l'appel cron
n'envoie pas de JWT ; l'accès est protégé par l'en-tête `x-cron-secret`) :

```sh
supabase functions deploy send-weigh-in-reminders --no-verify-jwt
```

`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis automatiquement.
Réponse : `{ checked, sent, removed, failed }`.

## 4. Job cron (toutes les 15 min)

Remplacer `<ref>` par la référence du projet :

```sql
select cron.schedule(
  'weigh-in-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://<ref>.supabase.co/functions/v1/send-weigh-in-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')
    ),
    body := '{}'::jsonb
  )
  $$
);
```

Vérifier : `select * from cron.job_run_details order by start_time desc limit 5;` et
`select * from net._http_response order by created desc limit 5;`.
Supprimer : `select cron.unschedule('weigh-in-reminders');`.
