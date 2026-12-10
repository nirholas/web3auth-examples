#!/usr/bin/env node
// Runs one shell command inside every example project, one project at a time,
// and stops at the first project where the command fails.
//
//   node scripts/each-example.mjs "npm run build"
//
// An example project is any directory below the repo root that has its own
// package.json. node_modules, build output and dot-directories are skipped.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKIP = new Set(["node_modules", "dist", "build", "out", "coverage", ".next", ".nuxt", ".svelte-kit", ".angular", ".output"]);

export const repoRoot = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

export function findExamples(root = repoRoot) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || SKIP.has(entry.name)) continue;
      const child = join(dir, entry.name);
      if (existsSync(join(child, "package.json"))) found.push(child);
      walk(child);
    }
  };
  walk(root);
  return found.sort();
}

export function runEach(command, { root = repoRoot, stdio = "inherit" } = {}) {
  const examples = findExamples(root);
  for (const [i, dir] of examples.entries()) {
    const name = relative(root, dir);
    console.log(`\n[${i + 1}/${examples.length}] ${name}: ${command}`);
    const result = spawnSync(command, { cwd: dir, shell: true, stdio });
    if (result.status !== 0) {
      const why = result.error ? result.error.message : `exit code ${result.status ?? result.signal}`;
      console.error(`\nStopped at ${name} (${why}).`);
      return { ok: false, failed: name, ran: i + 1, total: examples.length };
    }
  }
  return { ok: true, ran: examples.length, total: examples.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = process.argv.slice(2).join(" ").trim();
  if (!command) {
    console.error('Usage: node scripts/each-example.mjs "<command>"');
    process.exit(2);
  }
  process.exit(runEach(command).ok ? 0 : 1);
}
