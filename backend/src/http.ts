import { getUserByToken } from "./db.ts";
import type { TransactionSQL } from "bun";

export type User = NonNullable<Awaited<ReturnType<typeof getUserByToken>>>;

export const MAX_BODY_BYTES = 2 * 1024 * 1024;
const SMALL_BODY_BYTES = 16 * 1024;

export function bodyLimit(method: string, path: string) {
  return method === "POST" && path === "/api/learning" ? MAX_BODY_BYTES : SMALL_BODY_BYTES;
}

export class RequestBodyError extends Error {
  constructor(readonly status: 408 | 413) {
    super(status === 413 ? "Request body is too large." : "Request body took too long to arrive.");
  }
}

export function json(data: unknown, status = 200, extraHeaders: Record<string,string>={}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(), ...extraHeaders },
  });
}
export function throttled(wait: number) {
  return json({ error: "Too many requests. Try again shortly." }, 429, {
    "Retry-After": String(wait),
    "Cache-Control": "no-store",
  });
}
export function busy() {
  return json({ error: "Server is busy. Try again shortly." }, 503, {
    "Retry-After": "2",
    "Cache-Control": "no-store",
  });
}
export function capInFlight(max: number) {
  let active = 0;
  return async (run: () => Promise<Response>): Promise<Response> => {
    if (active >= max) return busy();
    active++;
    try {
      return await run();
    } finally {
      active--;
    }
  };
}
export function databaseBusy(error: unknown) {
  const { code, errno } = (error ?? {}) as { code?: string; errno?: string };
  return [code, errno].some(value => value === "55P03" || value === "57014" || value === "ERR_POSTGRES_CONNECTION_TIMEOUT");
}
export function corsHeaders(): Record<string,string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Expose-Headers": "Retry-After",
  };
}
export const bearerToken = (req:Request) => req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? '';
export async function getAuth(req: Request) {
  const token=bearerToken(req);
  return token ? getUserByToken(token) : null;
}
export async function lockSession(tx: TransactionSQL, req: Request, user: User) {
  // Check the token after acquiring the learner lock: deletion may have revoked it while this request waited.
  const rows = await tx`SELECT id FROM users WHERE id=${user.id} FOR UPDATE`;
  if (!rows.length) return false;
  const tokens = await tx`SELECT 1 FROM tokens WHERE user_id=${user.id} AND token=${bearerToken(req)}`;
  return tokens.length > 0;
}
export async function body<T>(req: Request): Promise<T> {
  if (!req.body) return {} as T;
  const maxBytes = bodyLimit(req.method, new URL(req.url).pathname);
  const reader = req.body.getReader();
  const buffer = new Uint8Array(maxBytes);
  let size = 0;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    void reader.cancel().catch(() => {});
  }, 10_000);
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (timedOut) throw new RequestBodyError(408);
      if (done) break;
      if (size + value.byteLength > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new RequestBodyError(413);
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
    const data = JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)));
    return data && typeof data === "object" && !Array.isArray(data) ? data as T : {} as T;
  } catch (error) {
    if (error instanceof RequestBodyError) throw error;
    return {} as T;
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
  }
}
