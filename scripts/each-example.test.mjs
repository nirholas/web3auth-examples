import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { execFileSync } from "node:child_process";
import { findExamples, repoRoot, runEach } from "./each-example.mjs";

const tmp = mkdtempSync(join(tmpdir(), "each-example-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const pkg = (dir, name) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, private: true }));
};

pkg(join(tmp, "b-group", "beta"), "beta");
pkg(join(tmp, "a-group", "alpha"), "alpha");
pkg(join(tmp, "a-group", "alpha", "server"), "alpha-server");
pkg(join(tmp, "a-group", "alpha", "node_modules", "dep"), "dep");
pkg(join(tmp, "a-group", "alpha", "dist"), "built");
pkg(join(tmp, ".hidden", "x"), "hidden");

test("finds nested example projects in path order and skips installed and built output", () => {
  const names = findExamples(tmp).map((d) => d.slice(tmp.length + 1));
  assert.deepEqual(names, [join("a-group", "alpha"), join("a-group", "alpha", "server"), join("b-group", "beta")]);
});

test("runs the command inside each project directory", () => {
  const result = runEach('node -e "require(\'fs\').writeFileSync(\'ran.txt\', require(\'./package.json\').name)"', { root: tmp, stdio: "ignore" });
  assert.deepEqual(result, { ok: true, ran: 3, total: 3 });
  assert.equal(readFileSync(join(tmp, "b-group", "beta", "ran.txt"), "utf8"), "beta");
  assert.equal(readFileSync(join(tmp, "a-group", "alpha", "server", "ran.txt"), "utf8"), "alpha-server");
});

test("stops at the first failing project", () => {
  const result = runEach('node -e "process.exit(require(\'./package.json\').name === \'alpha-server\' ? 3 : 0)"', { root: tmp, stdio: "ignore" });
  assert.deepEqual(result, { ok: false, failed: join("a-group", "alpha", "server"), ran: 2, total: 3 });
});

test("covers every example project tracked in this repository", () => {
  const tracked = execFileSync("git", ["ls-files", "*package.json"], { cwd: repoRoot, encoding: "utf8" })
    .split("\n").filter((f) => f && f !== "package.json").map((f) => join(repoRoot, f.replace(/\/?package\.json$/, "")));
  assert.deepEqual(findExamples(), [...new Set(tracked)].sort());
});
