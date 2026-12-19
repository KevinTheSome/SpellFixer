import { readdirSync, readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { json } from "./http.ts";
import { loadCurriculum } from "./curriculum.ts";

const CONTENT_DIR = process.env.CONTENT_DIR || join(dirname(fileURLToPath(import.meta.url)), "../content");

type PackEntry = { word: string; locale: string; syllables?: string[]; tags?: string[]; difficulty?: number; hint?: string; variants?:string[] };
type PackMeta = { id: string; locale: string; name: string; count: number; minDifficulty: number | null; maxDifficulty: number | null };

function readPacks() {
  const entriesById = new Map<string, PackEntry[]>();
  const catalog: PackMeta[] = [];
  if (!existsSync(CONTENT_DIR)) return { entriesById, catalog };
  for (const locale of readdirSync(CONTENT_DIR, { withFileTypes: true })) {
    if (!locale.isDirectory()) continue;
    const packsDir = join(CONTENT_DIR, locale.name, "packs");
    if (!existsSync(packsDir)) continue;
    for (const f of readdirSync(packsDir, { withFileTypes: true })) {
      if (!f.isFile() || !f.name.endsWith(".json")) continue;
      const name = f.name.slice(0, -5);
      try {
        const entries = JSON.parse(readFileSync(join(packsDir, f.name), "utf8")) as PackEntry[];
        const diffs = entries.map(e => e.difficulty).filter((d): d is number => typeof d === "number");
        const id = `${locale.name}/${name}`;
        catalog.push({
          id,
          locale: locale.name,
          name,
          count: entries.length,
          minDifficulty: diffs.length ? Math.min(...diffs) : null,
          maxDifficulty: diffs.length ? Math.max(...diffs) : null,
        });
        entriesById.set(id, entries);
      } catch { /* skip unreadable pack */ }
    }
  }
  catalog.sort((a, b) => a.id.localeCompare(b.id));
  return { entriesById, catalog };
}

let packs: ReturnType<typeof readPacks> | undefined;

export function listPacks(): PackMeta[] {
  return (packs ??= readPacks()).catalog;
}

export function loadPack(locale: string, name: string): PackEntry[] | null {
  if (!/^[a-zA-Z-]{2,10}$/.test(locale) || !/^[a-zA-Z0-9-]+$/.test(name)) return null;
  return (packs ??= readPacks()).entriesById.get(`${locale}/${name}`) ?? null;
}

export function handleContent(req: Request, url: URL) {
  const path = url.pathname;
  // Word packs are public so guest practice works without an account.
  if (path === "/api/curriculum" && req.method === "GET") return json(loadCurriculum());
  if (path === "/api/packs" && req.method === "GET") return json(listPacks());
  const packMatch = path.match(/^\/api\/packs\/([^/]+)\/([^/]+)$/);
  if (packMatch && req.method === "GET") {
    const pack = loadPack(decodeURIComponent(packMatch[1]), decodeURIComponent(packMatch[2]));
    if (!pack) return json({ error: "pack not found" }, 404);
    return json(pack);
  }
}
