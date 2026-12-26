// Load data into Convex. Data files never live in this repo: pass paths to wherever they are.
//
//   node scripts/import.mjs list following <export.json>      # from scripts/collect-accounts.js
//   node scripts/import.mjs list followers <export.json>
//   node scripts/import.mjs onco <classified.jsonl>            # {h, onco, kind, reason} per line
//   node scripts/import.mjs fields <tags.jsonl>...             # {h, field, kind, onco} per line
//   node scripts/import.mjs enrich <profiles-dir> <seeds-dir> [review.json]
//
// Add --prod to write to the production deployment instead of dev.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2).filter((a) => a !== "--prod");
const prod = process.argv.includes("--prod");
const run = (fn, payload) =>
  JSON.parse(
    execFileSync("npx", ["convex", "run", ...(prod ? ["--prod"] : []), fn, JSON.stringify(payload)], {
      encoding: "utf8",
      maxBuffer: 1 << 26,
    }).trim() || "null",
  );
const chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/**
 * A review entry may: replace current_roles, add roles, patch fields of a role or
 * affiliation by index ({ "affiliations": { "0": { "confidence": "medium", "note": "…" } } }),
 * and carry a free-text summary of what was checked.
 */
function applyReview(p, r) {
  if (!r) return p;
  if (r.current_roles) p.current_roles = r.current_roles;
  if (r.add_roles) p.current_roles = [...p.current_roles, ...r.add_roles];
  for (const key of ["current_roles", "affiliations"]) {
    for (const [i, patch] of Object.entries(r[`patch_${key}`] ?? {})) if (p[key]?.[i]) Object.assign(p[key][i], patch);
  }
  return p;
}

const [cmd, ...rest] = args;
if (cmd === "list") {
  const [list, file] = rest;
  if (!["following", "followers"].includes(list) || !file) throw new Error("usage: list <following|followers> <file>");
  const rows = JSON.parse(readFileSync(file, "utf8")).map((r, i) => ({
    h: r.h,
    name: r.name ?? r.h,
    bio: r.bio ?? "",
    av: r.av ?? "",
    pos: r.pos ?? i,
  }));
  const fetchedAt = Date.now();
  for (const [i, batch] of chunks(rows, 200).entries()) {
    run("accounts:upsertList", { list, fetchedAt, rows: batch });
    console.log(`${Math.min((i + 1) * 200, rows.length)}/${rows.length}`);
  }
  console.log(run("accounts:finishList", { list, fetchedAt }));
} else if (cmd === "onco") {
  const rows = readFileSync(rest[0], "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .map((r) => ({ h: r.h, onco: Boolean(r.onco), kind: r.kind ?? "", reason: r.reason ?? "" }));
  let missing = 0;
  for (const batch of chunks(rows, 300)) missing += run("accounts:setOnco", { rows: batch }).missing;
  console.log(`classified ${rows.length}; ${missing} not in accounts`);
} else if (cmd === "fields") {
  // JSONL of {h, field, kind, onco}, from a bio classifier.
  const rows = rest
    .flatMap((f) => readFileSync(f, "utf8").split("\n"))
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .map((r) => ({ h: r.h, field: r.field ?? "other", kind: r.kind ?? "person", onco: Boolean(r.onco) }));
  let missing = 0;
  for (const batch of chunks(rows, 400)) missing += run("accounts:setFields", { rows: batch }).missing;
  console.log(`tagged ${rows.length}; ${missing} not in accounts`);
} else if (cmd === "enrich") {
  const [dir, seeds, reviewFile] = rest;
  const review = reviewFile ? JSON.parse(readFileSync(reviewFile, "utf8")) : {};
  const counts = {};
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const handle = f.replace(/\.json$/, "");
    const profile = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const seedPath = join(seeds, f);
    if (existsSync(seedPath)) profile.followers = JSON.parse(readFileSync(seedPath, "utf8")).x_profile?.followers ?? undefined;
    const r = review[handle] ?? review[handle.toLowerCase()];
    applyReview(profile, r);
    const res = run("accounts:upsertEnrichment", {
      handle,
      model: profile.run_meta?.model ?? "unknown",
      profile,
      ...(r ? { review: r } : {}),
      enrichedAt: profile.run_meta?.finished_at ?? new Date().toISOString(),
    });
    counts[res] = (counts[res] ?? 0) + 1;
    if (res !== "ok") console.warn(`skip ${handle}: ${res}`);
  }
  console.log(counts);
} else {
  throw new Error("usage: import.mjs list|onco|fields|enrich … [--prod]");
}
