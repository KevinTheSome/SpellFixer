import { sql } from "../db.ts";
import { json, body, lockSession, type User } from "../http.ts";

export async function handleAccount(req: Request, url: URL, user: User, limitDeletion: () => Response | undefined) {
  const path = url.pathname;
  if (path === "/api/account/leaderboard") {
    const noCache = { "Cache-Control": "no-store" };
    if (req.method === "GET") {
      const [row] = await sql`SELECT leaderboard_opted_in_at FROM users WHERE id=${user.id}`;
      return json({ visible: row?.leaderboard_opted_in_at != null }, 200, noCache);
    }
    if (req.method === "POST") {
      const { visible } = await body<{ visible: unknown }>(req);
      if (typeof visible !== "boolean") return json({ error: "Visibility must be true or false" }, 400);
      return sql.begin(async tx => {
        if (!await lockSession(tx, req, user)) return json({ error: "unauthorized" }, 401);
        await tx`UPDATE users SET leaderboard_opted_in_at=
          CASE WHEN ${visible} THEN COALESCE(leaderboard_opted_in_at, now()) ELSE NULL END WHERE id=${user.id}`;
        return json({ visible }, 200, noCache);
      });
    }
  }
  if (req.method !== "DELETE" || (path !== "/api/account" && path !== "/api/account/data")) return;
  const { password } = await body<{ password: string }>(req);
  if (typeof password !== "string" || !password.trim()) return json({ error: "current password required" }, 400);
  const limited = limitDeletion();
  if (limited) return limited;

  return sql.begin(async tx => {
    if (!await lockSession(tx, req, user)) return json({ error: "unauthorized" }, 401);
    const rows = await tx`SELECT password_hash FROM users WHERE id=${user.id}`;
    if (!await Bun.password.verify(password.trim(), rows[0].password_hash)) return json({ error: "incorrect password" }, 403);

    if (path === "/api/account") {
      // Foreign-key cascades remove tokens, words, attempts and learning history together.
      await tx`DELETE FROM users WHERE id=${user.id}`;
      return json({ ok: true });
    }
    await tx`DELETE FROM words WHERE user_id=${user.id}`;
    await tx`DELETE FROM learning_attempts WHERE user_id=${user.id}`;
    await tx`DELETE FROM learning_tests WHERE user_id=${user.id}`;
    await tx`DELETE FROM practice_reminders WHERE user_id=${user.id}`;
    const learningKey = crypto.randomUUID();
    await tx`UPDATE users SET xp=0, learning_key=${learningKey}, leaderboard_opted_in_at=NULL WHERE id=${user.id}`;
    // Old sessions must not re-upload their cached progress after the wipe.
    await tx`DELETE FROM tokens WHERE user_id=${user.id}`;
    const token = crypto.randomUUID();
    await tx`INSERT INTO tokens(token, user_id) VALUES (${token},${user.id})`;
    return json({ token, username: user.username, learningKey }, 200, { "Cache-Control": "no-store" });
  });
}
