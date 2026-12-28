// Fails when a package the live product uses has a serious known security flaw.
//
//   npm run packages:check
//
// Run every day and on every change to the package list by .github/workflows/packages.yml.
// It looks only at what runs live (development tools are left out) and only at "high" and
// "critical" warnings. A warning we have looked at and can't fix yet goes in ACCEPTED, with
// the reason and a date: after that date it fails again, so nothing is forgotten.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const ACCEPTED = [
  {
    advisory: "GHSA-mrhx-c7xc-m3w5",
    package: "zod",
    reason: "Only inside InsForge's SDK, which has no fixed version. It leaves with the SDK (PEN-167).",
    until: "2027-02-28",
  },
];

// The serious warnings in an `npm audit --json` report that nobody has accepted.
export function problems(report, accepted = ACCEPTED, today = new Date().toISOString().slice(0, 10)) {
  if (!report?.vulnerabilities) throw new Error(`npm audit gave no report. ${report?.error?.summary ?? ""}`.trim());
  const found = new Map();
  for (const entry of Object.values(report.vulnerabilities)) {
    // `via` holds the flaw itself, or just the name of the package that brings it in.
    for (const via of entry.via) {
      if (typeof via !== "object" || !["high", "critical"].includes(via.severity)) continue;
      const advisory = String(via.url).split("/").pop();
      if (accepted.some((a) => a.advisory === advisory && a.package === via.name && a.until >= today)) continue;
      found.set(`${advisory} ${via.name}`, { advisory, package: via.name, severity: via.severity, title: via.title });
    }
  }
  return [...found.values()];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  // Under `npm run`, npm hands its own settings down, and npm audit refuses one of them.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("npm_config_")));
  const npm = (args, cwd) => spawnSync("npm", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, env, cwd }).stdout;
  // npm audit exits with 1 when it finds anything, so its report is read either way.
  const audit = (cwd) => problems(JSON.parse(npm(["audit", "--omit=dev", "--json"], cwd)));
  const root = path.resolve(import.meta.dirname, "..");
  // The worker's image installs a few packages of its own (worker/package.json), with no list
  // of exact versions: work out what it would get today, and look at that too.
  const worker = mkdtempSync(path.join(tmpdir(), "worker-packages-"));
  copyFileSync(path.join(root, "worker/package.json"), path.join(worker, "package.json"));
  npm(["install", "--package-lock-only", "--ignore-scripts", "--omit=dev"], worker);
  const list = [...audit(root), ...audit(worker)];
  rmSync(worker, { recursive: true, force: true });
  for (const p of list) console.error(`${p.severity}: ${p.package}: ${p.title} (https://github.com/advisories/${p.advisory})`);
  if (list.length) {
    console.error("\nTry `npm audit fix`. If there is no fix yet, see ACCEPTED in scripts/check-packages.mjs.");
    process.exit(1);
  }
  console.log("No serious known flaws in the packages that run live.");
}
