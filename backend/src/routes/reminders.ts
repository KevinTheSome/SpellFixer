import { createHash, timingSafeEqual } from "node:crypto";
import webPush from "web-push";
import { isUniqueViolation, sql } from "../db.ts";
import { bearerToken, body, json, lockSession, type User } from "../http.ts";

function pushConfig() {
  const { VAPID_SUBJECT: subject, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, REMINDER_JOB_SECRET: secret } = process.env;
  return subject && publicKey && privateKey && secret ? { subject, publicKey, privateKey, secret } : null;
}

function chromeEndpoint(value: unknown) {
  if (typeof value !== "string" || value.length > 2000) return null;
  // Only accept Chrome's push service. The server will make requests to this URL.
  return /^https:\/\/fcm\.googleapis\.com\/(fcm\/send|wp)\/[A-Za-z0-9_:-]+$/.test(value) ? value : null;
}

const noCache = { "Cache-Control": "no-store" };

export async function handleReminder(req: Request, url: URL, user: User) {
  if (url.pathname !== "/api/practice-reminder") return;
  if (req.method === "GET") {
    const [row] = await sql`SELECT reminder_time AS time, timezone FROM practice_reminders WHERE user_id=${user.id}`;
    return json({ publicKey: pushConfig()?.publicKey ?? null, time: row?.time ?? null, timezone: row?.timezone ?? null }, 200, noCache);
  }
  if (req.method === "DELETE") {
    return sql.begin(async tx => {
      if (!await lockSession(tx, req, user)) return json({ error: "unauthorized" }, 401);
      await tx`DELETE FROM practice_reminders WHERE user_id=${user.id}`;
      return json({ ok: true });
    });
  }
  if (req.method !== "POST") return;
  if (!pushConfig()) return json({ error: "Reminders are not configured on this server." }, 503);
  const { time, timezone, subscription } = await body<{
    time: unknown; timezone: unknown; subscription: { endpoint?: unknown; keys?: { auth?: unknown; p256dh?: unknown } };
  }>(req);
  const endpoint = chromeEndpoint(subscription?.endpoint);
  const { auth, p256dh } = subscription?.keys ?? {};
  if (!endpoint || typeof auth !== "string" || !/^[\w-]{22}$/.test(auth)
    || typeof p256dh !== "string" || !/^B[\w-]{86}$/.test(p256dh)
    || typeof time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
    || typeof timezone !== "string" || timezone.length > 100) {
    return json({ error: "Invalid reminder settings. Use Chrome on Android." }, 400);
  }
  const zones = await sql`SELECT 1 FROM pg_timezone_names WHERE name=${timezone}`;
  if (!zones.length) return json({ error: "Unsupported time zone." }, 400);
  try {
    return await sql.begin(async tx => {
      if (!await lockSession(tx, req, user)) return json({ error: "unauthorized" }, 401);
      await tx`
        INSERT INTO practice_reminders(user_id, endpoint, p256dh, auth, reminder_time, timezone)
        VALUES (${user.id}, ${endpoint}, ${p256dh}, ${auth}, ${time}, ${timezone})
        ON CONFLICT (user_id) DO UPDATE SET endpoint=EXCLUDED.endpoint, p256dh=EXCLUDED.p256dh,
          auth=EXCLUDED.auth, reminder_time=EXCLUDED.reminder_time, timezone=EXCLUDED.timezone`;
      return json({ ok: true });
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return json({ error: "This browser already receives reminders for another account." }, 409);
  }
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function dispatchReminders(req: Request) {
  const config = pushConfig();
  if (!config || !timingSafeEqual(digest(bearerToken(req)), digest(config.secret))) {
    return json({ error: "not found" }, 404);
  }
  const { subject, publicKey, privateKey } = config;
  // Claim before sending so overlapping scheduler runs cannot send twice.
  const reminders = await sql`
    WITH due AS (
      SELECT r.user_id, to_char(clock.local_time, 'YYYY-MM-DD') AS day
      FROM practice_reminders r
      CROSS JOIN LATERAL (SELECT now() AT TIME ZONE r.timezone AS local_time) clock
      WHERE to_char(clock.local_time, 'HH24:MI') >= r.reminder_time
        AND r.last_sent_day IS DISTINCT FROM to_char(clock.local_time, 'YYYY-MM-DD')
        AND NOT EXISTS (
          SELECT 1 FROM attempts a JOIN words w ON w.id=a.word_id
          WHERE w.user_id=r.user_id AND a.day=to_char(clock.local_time, 'YYYY-MM-DD')
        )
      ORDER BY r.user_id LIMIT 20 FOR UPDATE OF r SKIP LOCKED
    )
    UPDATE practice_reminders r SET last_sent_day=due.day FROM due
    WHERE r.user_id=due.user_id
    RETURNING r.user_id, r.endpoint, r.auth, r.p256dh, due.day`;
  const sent = await Promise.all(reminders.map(async (row: {
    user_id: number; endpoint: string; auth: string; p256dh: string; day: string;
  }) => {
    const endpoint = chromeEndpoint(row.endpoint);
    if (!endpoint) return false;
    try {
      await webPush.sendNotification(
        { endpoint, keys: { auth: row.auth, p256dh: row.p256dh } },
        "A few words today will keep your practice going.",
        { vapidDetails: { subject, publicKey, privateKey }, timeout: 5000, TTL: 1800, topic: "practice-reminder" },
      );
      return true;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await sql`DELETE FROM practice_reminders WHERE user_id=${row.user_id} AND endpoint=${endpoint}`;
      } else {
        console.warn("Practice reminder delivery failed", status ?? "network error");
      }
      // shortcut: skip an uncertain delivery for today; add retry tracking if missed reminders become frequent.
      return false;
    }
  }));
  return json({ attempted: reminders.length, sent: sent.filter(Boolean).length });
}
