import { expect, test } from "bun:test";
import { clientAddress, TokenBuckets } from "./rate-limit.ts";

test("tokens refill continuously and exhausted buckets stay separate by client and scope", () => {
  let now = 0;
  const buckets = new TokenBuckets(() => now);
  for (let i = 0; i < 10; i++) expect(buckets.take("login", "first")).toBe(0);
  expect(buckets.take("login", "first")).toBe(12);
  expect(buckets.take("login", "second")).toBe(0);
  expect(buckets.take("register", "first")).toBe(0);
  now += 11_001;
  expect(buckets.take("login", "first")).toBe(1);
  now += 999;
  expect(buckets.take("login", "first")).toBe(0);
  expect(buckets.take("login", "first")).toBe(12);
});

test("weighted requests and overflow do not evict an active bucket", () => {
  let now = 0;
  const buckets = new TokenBuckets(() => now, 1);
  expect(buckets.take("learning", "existing", 16)).toBe(0);
  expect(buckets.take("learning", "existing", 8)).toBe(8);
  expect(buckets.take("learning", "new")).toBe(5);
  now += 32_000;
  buckets.sweep();
  expect(buckets.take("learning", "new")).toBe(0);
});

test("only the configured immediate proxy can supply a single client IP", () => {
  const req = (ip: string) => new Request("http://local", {
    headers: { "X-Real-IP": ip, "X-Forwarded-For": "203.0.113.99" },
  });
  const addressOf = clientAddress("192.0.2.1");
  expect(clientAddress()(req("203.0.113.2"), "192.0.2.1")).toBe("192.0.2.1");
  expect(addressOf(req("203.0.113.2"), "192.0.2.5")).toBe("192.0.2.5");
  expect(addressOf(req("203.0.113.2"), "::ffff:192.0.2.1")).toBe("203.0.113.2");
  expect(addressOf(req("203.0.113.2, 203.0.113.3"), "192.0.2.1")).toBe("192.0.2.1");
  expect(addressOf(req("fe80::1%eth0"), "192.0.2.1")).toBe("192.0.2.1");
  expect(addressOf(req("203.0.113.2"))).toBe("unknown");
});
