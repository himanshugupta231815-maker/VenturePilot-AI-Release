import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const outZip = path.resolve(root, "..", "VenturePilot-AI-Release.zip");

// 1. Refuse to package a dirty working tree
const status = execSync("git status --porcelain", { encoding: "utf8" }).trim();
if (status) {
  console.error("REFUSED: Git working tree has uncommitted or untracked changes:\n" + status);
  console.error("Commit all intended changes before creating a release archive.");
  process.exit(1);
}

// 2. Ensure .env is never tracked
const trackedEnv = execSync("git ls-files .env .env.*", { encoding: "utf8" })
  .split(/\r?\n/)
  .filter((f) => f && f !== ".env.example");
if (trackedEnv.length > 0) {
  console.error("REFUSED: Secret env file(s) tracked by Git:", trackedEnv.join(", "));
  process.exit(1);
}

// 3. Create archive from HEAD
if (fs.existsSync(outZip)) fs.unlinkSync(outZip);
execSync(`git archive --format=zip --output="${outZip}" HEAD`, { stdio: "inherit" });

// 4. Validate ZIP contents (using .NET ZipFile on Windows or unzip on POSIX)
let entries = [];
if (process.platform === "win32") {
  const psCmd = `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead('${outZip}'); $z.Entries | ForEach-Object { $_.FullName }; $z.Dispose()`;
  entries = execSync(`powershell -NoProfile -Command "${psCmd}"`, { encoding: "utf8" })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
} else {
  entries = execSync(`unzip -Z1 "${outZip}"`, { encoding: "utf8" })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const prohibited = [
  /^\.env($|\.)(?!example)/i,
  /^node_modules\//,
  /^dist\//,
  /^\.git\//,
  /\.db(-wal|-shm)?$/i,
  /^server\/uploads\//,
];
for (const entry of entries) {
  if (prohibited.some((rx) => rx.test(entry))) {
    fs.unlinkSync(outZip);
    console.error(`VALIDATION FAILED: Prohibited file found in release ZIP: ${entry}`);
    process.exit(1);
  }
}

const required = [
  ".env.example",
  "package.json",
  "package-lock.json",
  "README.md",
  "Dockerfile",
  "render.yaml",
  "server/database/migrations/001_initial_schema.sql",
  "server/database/migrations/002_worker_heartbeats_and_cancellation.sql",
];
for (const reqFile of required) {
  if (!entries.includes(reqFile)) {
    fs.unlinkSync(outZip);
    console.error(`VALIDATION FAILED: Missing required file in release ZIP: ${reqFile}`);
    process.exit(1);
  }
}

console.log(`Release ZIP validated (${entries.length} files): ${outZip}`);
