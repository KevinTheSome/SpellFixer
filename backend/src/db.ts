import { SQL } from "bun";

const databaseUrl = process.env.DATABASE_URL || "postgres://app:app@localhost:5432/app";
// Startup migrations may take longer than a request, especially on existing databases.
const startup = new SQL(databaseUrl, { max: 1, connectionTimeout: 5 });
// postgres may still be starting (docker) — retry briefly
for (let i = 0; i < 30; i++) {
  try {
    await startup`SELECT 1`;
    break;
  } catch {
    if (i === 29) throw new Error("cannot reach postgres (DATABASE_URL)");
    await Bun.sleep(1000);
  }
}

// Additive schema changes preserve existing learner data.
await startup`
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
)`;
await startup`
CREATE TABLE IF NOT EXISTS tokens (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW()
)`;
// A new account or a reset must never inherit an older browser's upload queue.
await startup`ALTER TABLE users ADD COLUMN IF NOT EXISTS learning_key UUID NOT NULL DEFAULT gen_random_uuid()`;
await startup`ALTER TABLE users ADD COLUMN IF NOT EXISTS leaderboard_opted_in_at TIMESTAMPTZ`;
await startup`
CREATE TABLE IF NOT EXISTS words (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, word)
)`;
await startup`
CREATE TABLE IF NOT EXISTS attempts (
  id SERIAL PRIMARY KEY,
  word_id INTEGER NOT NULL REFERENCES words(id) ON DELETE CASCADE,
  correct INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  day TEXT,
  hour INTEGER
)`;

await startup`ALTER TABLE words ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'en'`;
await startup`ALTER TABLE words ADD COLUMN IF NOT EXISTS saved BOOLEAN NOT NULL DEFAULT TRUE`;
await startup`ALTER TABLE words ADD COLUMN IF NOT EXISTS misspell BOOLEAN NOT NULL DEFAULT FALSE`;
await startup`ALTER TABLE words DROP CONSTRAINT IF EXISTS words_user_id_word_key`;
await startup`CREATE UNIQUE INDEX IF NOT EXISTS words_language_key ON words(user_id, locale, word)`;
await startup`ALTER TABLE attempts ADD COLUMN IF NOT EXISTS eligible BOOLEAN NOT NULL DEFAULT TRUE`;
await startup`ALTER TABLE attempts ADD COLUMN IF NOT EXISTS exercise TEXT NOT NULL DEFAULT 'practice'`;
await startup`ALTER TABLE attempts ADD COLUMN IF NOT EXISTS event_id UUID`;
await startup`CREATE TABLE IF NOT EXISTS learning_attempts (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id UUID NOT NULL, payload JSONB NOT NULL, PRIMARY KEY(user_id,id)
)`;
await startup`CREATE TABLE IF NOT EXISTS learning_tests (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id UUID NOT NULL, payload JSONB NOT NULL, PRIMARY KEY(user_id,id)
)`;
await startup`UPDATE learning_attempts SET payload=(payload #>> '{}')::jsonb WHERE jsonb_typeof(payload)='string'`;
await startup`UPDATE learning_tests SET payload=(payload #>> '{}')::jsonb WHERE jsonb_typeof(payload)='string'`;
await startup`
CREATE TABLE IF NOT EXISTS practice_reminders (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  reminder_time TEXT NOT NULL,
  timezone TEXT NOT NULL,
  last_sent_day TEXT
)`;
await startup.close();

export const sql = new SQL(databaseUrl, {
  max: 8,
  connectionTimeout: 5,
  connection: {
    statement_timeout: 8_000,
    lock_timeout: 2_000,
    idle_in_transaction_session_timeout: 10_000,
  },
});

export async function getUserByToken(token: string) {
  const rows = await sql`
    SELECT u.id, u.username, u.learning_key AS "learningKey" FROM tokens t
    JOIN users u ON u.id = t.user_id WHERE t.token = ${token}`;
  return (
    (rows[0] as unknown as { id: number; username: string; learningKey: string } | undefined) ?? null
  );
}

// postgres reports counts/sums as strings (int8/numeric) — coerce once here
export const num = (v: unknown) => (v == null ? 0 : Number(v));

export function isUniqueViolation(e: any) {
  return (
    e?.code === "23505" || /unique|duplicate/i.test(String(e?.message ?? e))
  );
}

export function hello(number: number) {}
