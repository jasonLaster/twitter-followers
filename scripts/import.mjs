// Load data into Convex. Data files never live in this repo: pass paths to wherever they are.
//
//   node scripts/import.mjs list following <export.json>      # from scripts/collect-accounts.js
//   node scripts/import.mjs list followers <export.json>
//   node scripts/import.mjs onco <classified.jsonl>            # {h, onco, kind, reason} per line
//   node scripts/import.mjs fields <tags.jsonl>...             # {h, field, kind, onco} per line
//   node scripts/import.mjs enrich <profiles-dir> <seeds-dir> [review.json]
//   node scripts/import.mjs cards                               # rebuild list cards from stored profiles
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

/** Facts whose only source is X itself are self-reported: never shown above Medium (same rule as lib/view.ts). */
const X_ONLY = /\/\/(x|twitter)\.com\/|fxtwitter/;
const capConf = (conf, sources = []) => {
  const urls = sources.filter((u) => typeof u === "string" && u.startsWith("http"));
  return conf === "high" && (urls.length === 0 || urls.every((u) => X_ONLY.test(u))) ? "medium" : conf;
};

/** The small summary the directory list needs; the full profile loads only when someone opens it. */
function toCard(p) {
  const cur = p.current_roles?.[0];
  const past = p.past_roles?.[0];
  const role = cur
    ? { text: `${cur.title} — ${cur.organization}`, conf: capConf(cur.confidence, cur.sources) }
    : past
      ? { text: `Former ${past.title} — ${past.organization}`, conf: capConf(past.confidence, past.sources) }
      : null;
  return {
    role: role?.text ?? null,
    conf: role?.conf ?? null,
    line: p.one_line_bio ?? "",
    topics: (p.topics ?? []).map((t) => t.topic).slice(0, 6),
    affs: (p.affiliations ?? []).map((a) => a.name).slice(0, 4),
    followers: p.followers ?? null,
  };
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
  const rows = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const handle = f.replace(/\.json$/, "");
    const profile = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const seedPath = join(seeds, f);
    if (existsSync(seedPath)) profile.followers = JSON.parse(readFileSync(seedPath, "utf8")).x_profile?.followers ?? undefined;
    const r = review[handle] ?? review[handle.toLowerCase()];
    applyReview(profile, r);
    rows.push({
      handle,
      model: profile.run_meta?.model ?? "unknown",
      profile,
      card: toCard(profile),
      ...(r ? { review: r } : {}),
      enrichedAt: profile.run_meta?.finished_at ?? new Date().toISOString(),
    });
  }
  const counts = {};
  for (const [i, batch] of chunks(rows, 40).entries()) {
    for (const [h, res] of Object.entries(run("accounts:upsertEnrichments", { rows: batch }))) {
      counts[res] = (counts[res] ?? 0) + 1;
      if (res !== "ok") console.warn(`skip ${h}: ${res}`);
    }
    if (i % 10 === 9) console.log(`${Math.min((i + 1) * 40, rows.length)}/${rows.length}`);
  }
  console.log(counts);
} else if (cmd === "cards") {
  // Recompute every account's list card from the stored profiles.
  let cursor = null;
  let n = 0;
  do {
    const page = run("accounts:enrichmentHandles", { cursor });
    run("accounts:setCards", { rows: page.rows.map((r) => ({ handle: r.handle, card: toCard(r.profile) })) });
    n += page.rows.length;
    cursor = page.cursor;
  } while (cursor);
  console.log(`cards ${n}`);
} else {
  throw new Error("usage: import.mjs list|onco|fields|enrich … [--prod]");
}
