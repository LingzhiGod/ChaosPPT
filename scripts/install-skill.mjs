#!/usr/bin/env node
import { cp, mkdir, mkdtemp, rename, rm, lstat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { browserOptions } from "../src/browser.js";
import path from "node:path";
import { homedir, tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const destination = path.resolve(
  process.argv[2] ||
    path.join(
      process.env.CODEX_HOME || path.join(homedir(), ".codex"),
      "skills/chaosppt",
    ),
);
let temp;
try {
  if (
    await lstat(destination).catch((e) => {
      if (e.code === "ENOENT") return null;
      throw e;
    })
  )
    throw new Error(
      "Destination already exists; choose an empty destination to preserve existing skills",
    );
  await mkdir(path.dirname(destination), { recursive: true });
  temp = await mkdtemp(
    path.join(path.dirname(destination), ".chaosppt-install-"),
  );
  await cp(path.join(root, "skills/chaosppt"), temp, { recursive: true });
  const engine = path.join(temp, "assets/engine");
  await mkdir(engine, { recursive: true });
  for (const name of [
    "src",
    "assets",
    "templates",
    "package.json",
    "package-lock.json",
  ])
    await cp(path.join(root, name), path.join(engine, name), {
      recursive: true,
    });
  const run = (program, args) => {
    const p = spawnSync(program, args, { cwd: engine, stdio: "inherit" });
    if (p.error) throw p.error;
    if (p.status !== 0)
      throw new Error(`${program} failed with status ${p.status}`);
  };
  const ci = [
    "ci",
    "--omit=dev",
    "--ignore-scripts",
    "--cache",
    process.env.npm_config_cache || path.join(tmpdir(), "chaosppt-npm-cache"),
  ];
  if (process.platform === "win32") {
    // Node cannot spawn npm.cmd directly. Keep arguments out of the shell.
    const dirs = [path.dirname(process.execPath), ...(process.env.PATH || "").split(path.delimiter)];
    const npm = [
      process.env.npm_execpath,
      ...dirs.filter(Boolean).map((dir) => path.join(dir, "node_modules/npm/bin/npm-cli.js")),
    ].find((file) => file && path.basename(file) === "npm-cli.js" && existsSync(file));
    if (!npm) throw new Error("npm-cli.js not found. Run npm run install-skill with Node.js and npm installed.");
    run(process.execPath, [npm, ...ci]);
  } else {
    run("npm", ci);
  }
  const { chromium } = createRequire(path.join(engine, "package.json"))("playwright");
  if (!browserOptions(chromium).channel)
    run(process.execPath, [
      path.join(engine, "node_modules/playwright/cli.js"),
      "install",
      "chromium",
    ]);
  await rename(temp, destination);
  temp = null;
  console.log(JSON.stringify({ ok: true, skill: destination }));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  if (temp) await rm(temp, { recursive: true, force: true });
}
