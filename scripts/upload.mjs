#!/usr/bin/env node
// Upload a private skill to skills.sam1.space (R2 + D1). Not stored in the repo.
//
// Usage:
//   SKILLS_TOKEN=... node scripts/upload.mjs <folder|SKILL.md> [--slug name] [--url https://skills.sam1.space]
//
// The folder name (or --slug) becomes the install path: /internal/<slug>
// Uploading a folder includes every text file in it, skipping dotfiles, .git, node_modules, and __pycache__.
import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { statSync } from "node:fs";

function flag(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const skipped = new Set([".git", "node_modules", "__pycache__"]);

async function collectFiles(dir, prefix = "") {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || skipped.has(entry.name)) continue;
    const full = join(dir, entry.name);
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...await collectFiles(full, path));
    } else if (entry.isFile() && path !== "SKILL.md") {
      const content = await readFile(full);
      if (content.includes(0)) throw new Error(`binary files are not supported: ${path}`);
      files.push({ path, content: content.toString("utf8") });
    }
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

const target = process.argv[2];
if (!target || target.startsWith("--")) {
  console.error("usage: node scripts/upload.mjs <folder|SKILL.md> [--slug name] [--url url]");
  process.exit(1);
}

const token = process.env.SKILLS_TOKEN;
if (!token) {
  console.error("SKILLS_TOKEN is not set");
  process.exit(1);
}

const base = (flag("url", process.env.SKILLS_URL ?? "https://skills.sam1.space")).replace(/\/$/, "");
const isDir = statSync(target).isDirectory();
const file = isDir ? join(target, "SKILL.md") : target;
const slug = flag("slug", isDir ? basename(target) : basename(dirname(file)));
const content = await readFile(file, "utf8");
const files = isDir ? await collectFiles(target) : undefined;

const response = await fetch(`${base}/api/private`, {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(files ? { slug, content, files } : { slug, content }),
});

const result = await response.json().catch(() => ({}));
if (!response.ok) {
  console.error(result.error ?? `upload failed (${response.status})`);
  process.exit(1);
}

console.log(`uploaded ${slug}${files ? ` (${files.length} file${files.length === 1 ? "" : "s"})` : ""}`);
console.log(`install: npx skills add ${base}/internal/${slug}`);
