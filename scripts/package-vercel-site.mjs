import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distPath = path.join(repoRoot, "dist");
const sitePath = path.join(repoRoot, "public", "site");

await fs.rm(sitePath, { recursive: true, force: true });
await fs.mkdir(path.dirname(sitePath), { recursive: true });
await fs.cp(distPath, sitePath, { recursive: true });
