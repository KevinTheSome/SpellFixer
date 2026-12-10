import { handleRequest } from "./app.ts";

const PORT = Number(process.env.PORT || 3000);
Bun.serve({ port: PORT, fetch: handleRequest });

console.log(`backend listening on ${PORT}`);
