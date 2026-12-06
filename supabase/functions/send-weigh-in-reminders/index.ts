// Edge Function (Deno) : envoie les rappels de pesée Web Push dus maintenant.
// Appelée toutes les 15 min par pg_cron (cf. supabase/migrations/README-push.md) avec l'en-tête x-cron-secret.
// Secrets lus dans Vault via public.get_push_config() (repli : variables d'environnement).
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import { isReminderDue, zonedDateTime } from './pushDue.js'

const PAYLOAD = JSON.stringify({
  title: 'Pesée du jour',
  body: "C'est l'heure de te peser. Ça prend 10 secondes.",
  url: '/',
  tag: 'weigh-in',
})

type Subscription = {
  endpoint: string
  user_id: string
  p256dh: string
  auth: string
  tz: string
  schedule: Record<string, unknown>
  last_sent_date: string | null
}

type PushConfig = {
  vapid_public?: string | null
  vapid_private?: string | null
  vapid_subject?: string | null
  cron_secret?: string | null
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function localNow(now: Date, tz: string) {
  try {
    return zonedDateTime(now, tz)
  } catch {
    return zonedDateTime(now, 'UTC')
  }
}

Deno.serve(async (req) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: rawConfig, error: configError } = await supabase.rpc('get_push_config')
  if (configError) console.error('get_push_config', configError.message)
  const config = (rawConfig ?? {}) as PushConfig

  const cronSecret = config.cron_secret || Deno.env.get('PUSH_CRON_SECRET')
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    return json({ error: 'unauthorized' }, 401)
  }

  const vapidPublic = config.vapid_public || Deno.env.get('VAPID_PUBLIC_KEY')
  const vapidPrivate = config.vapid_private || Deno.env.get('VAPID_PRIVATE_KEY')
  const vapidSubject = config.vapid_subject || Deno.env.get('VAPID_SUBJECT') || 'mailto:noreply@example.com'
  if (!vapidPublic || !vapidPrivate) return json({ error: 'missing VAPID keys' }, 500)
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)

  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('endpoint, user_id, p256dh, auth, tz, schedule, last_sent_date')
    .eq('enabled', true)
  if (error) return json({ error: error.message }, 500)

  const now = new Date()
  const lastEntryCache = new Map<string, string | null>()
  let sent = 0
  let removed = 0
  let failed = 0

  for (const sub of (subs ?? []) as Subscription[]) {
    const { localDate, localTime } = localNow(now, sub.tz)
    const common = { schedule: sub.schedule, localDate, localTime, lastSentDate: sub.last_sent_date }
    // Pré-filtre sans requête (heure, jour, déjà envoyé) : sur-ensemble des envois réels.
    if (!isReminderDue({ ...common, lastEntryDate: null, hasEntryToday: false })) continue

    const cacheKey = `${sub.user_id}|${localDate}`
    if (!lastEntryCache.has(cacheKey)) {
      const { data: rows, error: entriesError } = await supabase
        .from('entries')
        .select('date')
        .eq('user_id', sub.user_id)
        .lte('date', localDate)
        .order('date', { ascending: false })
        .limit(1)
      if (entriesError) {
        console.error('entries', entriesError.message)
        failed++
        continue
      }
      lastEntryCache.set(cacheKey, rows?.[0]?.date ?? null)
    }
    const lastEntryDate = lastEntryCache.get(cacheKey) ?? null
    if (!isReminderDue({ ...common, lastEntryDate, hasEntryToday: lastEntryDate === localDate })) continue

    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, PAYLOAD, {
        TTL: 4 * 60 * 60,
        urgency: 'normal',
      })
      await supabase
        .from('push_subscriptions')
        .update({ last_sent_date: localDate, updated_at: new Date().toISOString() })
        .eq('endpoint', sub.endpoint)
      sent++
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode
      if (status === 404 || status === 410) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
        removed++
      } else {
        console.error('sendNotification', status, (err as Error)?.message)
        failed++
      }
    }
  }

  return json({ checked: subs?.length ?? 0, sent, removed, failed })
})
