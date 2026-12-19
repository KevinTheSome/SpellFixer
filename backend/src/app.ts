import { bodyLimit, busy, capInFlight, corsHeaders, databaseBusy, getAuth, json, RequestBodyError, throttled } from "./http.ts";
import { handleContent } from "./content.ts";
import { handleAuth } from "./routes/auth.ts";
import { handleAccount } from "./routes/account.ts";
import { handleLearning } from "./routes/learning.ts";
import { handleWords } from "./routes/words.ts";
import { handleLeaderboard, handleStatistics } from "./routes/statistics.ts";
import { dispatchReminders, handleReminder } from "./routes/reminders.ts";
import { handleSuggestions } from "./spelling.ts";
import { TokenBuckets, limits } from "./rate-limit.ts";

const publicScopes = new Map<string, keyof typeof limits>([
  ["POST /api/auth/login", "login"],
  ["POST /api/auth/register", "register"],
  ["POST /api/spelling/suggestions", "suggestions"],
  ["GET /api/leaderboard", "leaderboard"],
]);

export function createRequestHandler(buckets = new TokenBuckets()) {
  const reads = capInFlight(16);
  const writes = capInFlight(8);
  const passwords = capInFlight(4);
  const syncs = capInFlight(4);
  const suggestions = capInFlight(2);
  return async (req: Request, address = "unknown"): Promise<Response> => {
    const method = req.method;
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });
    const url = new URL(req.url);
    const path = url.pathname;
    if (path === "/health") return json({ ok: true });

    const ipWait = buckets.take("api", address) || buckets.take("apiTotal");
    if (ipWait) return throttled(ipWait);
    const scope = publicScopes.get(`${method} ${path}`);
    if (scope) {
      const wait = buckets.take(scope, address) || (scope === "register" ? buckets.take("registerTotal") : 0);
      if (wait) return throttled(wait);
    }
    if (Number(req.headers.get("Content-Length")) > bodyLimit(method, path)) {
      return json({ error: "Request body is too large." }, 413);
    }

    try {
      const content = handleContent(req, url);
      if (content) return content;
      if (scope === "suggestions") {
        const wait = buckets.take("suggestionsTotal");
        if (wait) return throttled(wait);
        return await suggestions(() => handleSuggestions(req));
      }
      const run = () => dispatchDatabase(req, url, buckets);
      if (method === "GET" || method === "HEAD") return await reads(run);
      if (scope === "login" || scope === "register" || isDeletion(method, path)) {
        return await passwords(() => writes(run));
      }
      if (method === "POST" && path === "/api/learning") return await syncs(() => writes(run));
      return await writes(run);
    } catch (error) {
      if (error instanceof RequestBodyError) return json({ error: error.message }, error.status);
      if (error instanceof URIError) return json({ error: "Invalid URL." }, 400);
      if (databaseBusy(error)) return busy();
      throw error;
    }
  };
}

function isDeletion(method: string, path: string) {
  return method === "DELETE" && (path === "/api/account" || path === "/api/account/data");
}

async function dispatchDatabase(req: Request, url: URL, buckets: TokenBuckets): Promise<Response> {
  const method = req.method;
  const path = url.pathname;
  if (path === "/internal/practice-reminders" && method === "POST") return dispatchReminders(req);
  const publicResponse = await handleAuth(req, url) ?? await handleLeaderboard(req, url);
  if (publicResponse) return publicResponse;

  // Protected handlers only receive an authenticated user; ownership checks stay in their queries.
  const user = await getAuth(req);
  if (!user) {
    if (path === "/api/practice-reminder" || path.startsWith("/api/words") || path.startsWith("/api/attempts") || path.startsWith("/api/stats") || path.startsWith("/api/activity") || path.startsWith("/api/learning") || path.startsWith("/api/account")) {
      return json({ error: "unauthorized - login or use guest mode (local)" }, 401);
    }
    return json({ error: "not found" }, 404);
  }
  const account = String(user.id);
  const accountScope = path === "/api/stats" || path === "/api/activity" || (path === "/api/learning" && method === "GET") ? "stats"
    : (path === "/api/words" && method === "POST") || (/^\/api\/words\/\d+$/.test(path) && method === "DELETE") ? "words"
    : undefined;
  if (accountScope) {
    const wait = buckets.take(accountScope, account);
    if (wait) return throttled(wait);
  }
  return await handleAccount(req, url, user, () => {
    const wait = buckets.take("deletion", account);
    return wait ? throttled(wait) : undefined;
  })
    ?? await handleReminder(req, url, user)
    ?? await handleLearning(req, url, user, cost => {
      const wait = buckets.take("learning", account, cost);
      return wait ? throttled(wait) : undefined;
    })
    ?? await handleWords(req, url, user)
    ?? await handleStatistics(req, url, user)
    ?? json({ error: "not found" }, 404);
}
