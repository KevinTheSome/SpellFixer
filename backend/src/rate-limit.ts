import { isIP } from "node:net";

type Policy = { burst: number; perMinute: number };
type Bucket = { tokens: number; updated: number; fullAt: number };

export const limits = {
  apiTotal: { burst: 600, perMinute: 4800 },
  api: { burst: 300, perMinute: 1200 },
  login: { burst: 10, perMinute: 5 },
  register: { burst: 30, perMinute: 1 },
  registerTotal: { burst: 40, perMinute: 6 },
  suggestions: { burst: 10, perMinute: 20 },
  suggestionsTotal: { burst: 20, perMinute: 120 },
  leaderboard: { burst: 15, perMinute: 30 },
  learning: { burst: 20, perMinute: 30 },
  stats: { burst: 30, perMinute: 60 },
  words: { burst: 30, perMinute: 30 },
  deletion: { burst: 5, perMinute: 2 },
} satisfies Record<string, Policy>;

export class TokenBuckets {
  // shortcut: counters are local to one process; share them at the edge before scaling replicas.
  private buckets = new Map<string, Bucket>();

  constructor(private now = () => performance.now(), private maxKeys = 50_000) {}

  sweep() {
    const now = this.now();
    for (const [key, bucket] of this.buckets) {
      if (bucket.fullAt <= now) this.buckets.delete(key);
    }
  }

  take(scope: keyof typeof limits, client = "", cost = 1): number {
    const { burst, perMinute } = limits[scope];
    const now = this.now();
    const key = `${scope}:${client}`;
    const bucket = this.buckets.get(key);
    if (!bucket && this.buckets.size >= this.maxKeys) return 5;

    const refill = perMinute / 60_000;
    const tokens = bucket ? Math.min(burst, bucket.tokens + (now - bucket.updated) * refill) : burst;
    if (tokens < cost) return Math.max(1, Math.ceil((cost - tokens) / refill / 1000));

    const remaining = tokens - cost;
    this.buckets.set(key, { tokens: remaining, updated: now, fullAt: now + (burst - remaining) / refill });
    return 0;
  }
}

function canonicalIP(value: string) {
  if (value.length > 45 || value.includes("%")) return null;
  if (isIP(value) === 4) return value;
  if (isIP(value) !== 6) return null;
  const address = new URL(`http://[${value}]`).hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(address);
  if (!mapped) return address;
  const high = parseInt(mapped[1], 16), low = parseInt(mapped[2], 16);
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
}

export function clientAddress(trustedProxy?: string) {
  const proxy = trustedProxy ? canonicalIP(trustedProxy) : null;
  if (trustedProxy && !proxy) throw new Error("TRUSTED_PROXY_IP must be a single IP address");
  return (req: Request, remoteAddress?: string) => {
    const peer = canonicalIP(remoteAddress ?? "");
    // The configured proxy must replace this header with one verified client address.
    return (peer && peer === proxy ? canonicalIP(req.headers.get("X-Real-IP") ?? "") : null) ?? peer ?? "unknown";
  };
}
