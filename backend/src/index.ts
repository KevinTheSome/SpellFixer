import { createRequestHandler } from "./app.ts";
import { MAX_BODY_BYTES } from "./http.ts";
import { clientAddress, TokenBuckets } from "./rate-limit.ts";

const PORT = Number(process.env.PORT || 3000);
const buckets = new TokenBuckets();
const addressOf = clientAddress(process.env.TRUSTED_PROXY_IP);
const handleRequest = createRequestHandler(buckets);
setInterval(() => buckets.sweep(), 5_000).unref();
Bun.serve({
  port: PORT,
  maxRequestBodySize: MAX_BODY_BYTES,
  idleTimeout: 15,
  fetch(req, server) {
    return handleRequest(req, addressOf(req, server.requestIP(req)?.address));
  },
});

console.log(`backend listening on ${PORT}`);
