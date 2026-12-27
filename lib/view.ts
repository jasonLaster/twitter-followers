import type { Account, Confidence, Enrichment } from "@/types/types";

export interface Fact {
  text: string;
  confidence: Confidence;
  sourceUrl: string | null;
  sourceLabel: string;
  note?: string;
}

export interface AccountView {
  id: string;
  handle: string;
  name: string;
  avatarUrl: string;
  bio: string;
  /** one_line_bio from the enrichment, when loaded. */
  summary?: string;
  roleShort: string;
  confidence: Confidence | null;
  followers: string;
  tags: string[];
  topics: string[];
  roles: Fact[];
  affiliations: Fact[];
  posts: { url: string; excerpt: string; citation: string; date: string }[];
  unknowns: string[];
  provenance: string;
  search: string;
}

export const TOPIC_FILTERS: [string, RegExp][] = [
  ["Breast cancer", /breast|her2|tnbc|cdk4|lobular|endocrine|ER-low/i],
  ["ADCs", /\bADCs?\b|antibody.drug|trop-?2|conjugate/i],
  ["Drug development", /phase 1|phase I\b|early.phase|drug development|precision|tissue.agnostic|first.in.human/i],
  ["Hematology", /lymphom|leuk|myelom|hemat|haemat|transplant|car.t|cellular therap/i],
  ["GI / GU", /gastro|\bGI\b|colorectal|pancrea|biliary|prostate|kidney|renal|bladder|urothel|\bGU\b|sarcoma/i],
  ["Biotech & writing", /biotech|venture|\bAI\b|drug discovery|newsletter|investment/],
];

const X_ONLY = /\/\/(x|twitter)\.com\/|fxtwitter/;

function label(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return (host.length < 26 ? host : host.slice(0, 24) + "…") + " ↗";
  } catch {
    return "source ↗";
  }
}

/** Facts whose only source is X itself are self-reported: never shown above Medium. */
function fact(text: string, confidence: Confidence, sources: string[], note?: string): Fact {
  const urls = sources.filter((s) => s.startsWith("http"));
  let conf = confidence;
  let n = note;
  if (conf === "high" && (urls.length === 0 || urls.every((u) => X_ONLY.test(u)))) {
    conf = "medium";
    n = [note, "Only source is X; shown as self-reported."].filter(Boolean).join(" · ");
  }
  return {
    text,
    confidence: conf,
    sourceUrl: urls[0] ?? null,
    sourceLabel: urls[0] ? label(urls[0]) : "no source",
    note: n,
  };
}

function compact(n?: number): string {
  if (n == null) return "";
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

/** List view from the card alone; the dossier upgrades it with toView once the profile loads. */
export function cardView(a: Account): AccountView {
  const c = a.card;
  const topics = c?.topics ?? [];
  const roleShort = c?.role ?? a.bio;
  const hay = [...topics, a.bio, c?.role ?? ""].join(" ");
  return {
    id: a.handle.toLowerCase(),
    handle: a.handle,
    name: a.name,
    avatarUrl: a.avatar_url,
    bio: a.bio,
    roleShort,
    confidence: c?.conf ?? null,
    followers: compact(c?.followers ?? undefined),
    tags: a.is_onco || c ? TOPIC_FILTERS.filter(([, rx]) => rx.test(hay)).map(([n]) => n) : [],
    topics,
    roles: [],
    affiliations: [],
    posts: [],
    unknowns: [],
    provenance: c ? "Loading profile…" : "Not enriched yet",
    search: [a.name, a.handle, a.bio, roleShort, c?.line ?? "", ...topics, ...(c?.affs ?? [])].join(" ").toLowerCase(),
  };
}

export function toView(a: Account): AccountView {
  const e: Enrichment | null = a.enrichment ?? null;
  const roles = e
    ? e.current_roles.map((r) => fact(`${r.title} — ${r.organization}`, r.confidence, r.sources, r.note))
    : [];
  if (e && roles.length === 0 && e.past_roles[0]) {
    const p = e.past_roles[0];
    roles.push(fact(`Former ${p.title} — ${p.organization}${p.years ? ` (${p.years})` : ""}`, p.confidence, p.sources, "No current role confirmed."));
  }
  const affiliations = e
    ? e.affiliations.slice(0, 6).map((x) => fact(x.role ? `${x.name} — ${x.role}` : x.name, x.confidence, x.sources, x.note))
    : [];
  const topics = e ? e.topics.map((t) => t.topic).slice(0, 6) : [];
  const hay = [...topics, a.bio, ...roles.map((r) => r.text)].join(" ");
  const tags = a.is_onco || e ? TOPIC_FILTERS.filter(([, rx]) => rx.test(hay)).map(([n]) => n) : [];
  const roleShort = roles[0]?.text ?? a.bio;
  return {
    id: a.handle.toLowerCase(),
    handle: a.handle,
    name: a.name,
    avatarUrl: a.avatar_url,
    bio: a.bio,
    summary: e?.one_line_bio,
    roleShort,
    confidence: roles[0]?.confidence ?? null,
    followers: compact(e?.followers),
    tags,
    topics,
    roles,
    affiliations,
    posts: e
      ? e.notable_tweets.slice(0, 4).map((t) => ({
          url: t.url,
          excerpt: t.summary,
          citation: `${(t.likes ?? 0).toLocaleString("en-US")} likes · ${t.why_notable}`,
          date: t.date,
        }))
      : [],
    unknowns: e?.unknowns ?? [],
    provenance: e
      ? `${e.run_meta.model} · ${e.sources.length} sources${e.run_meta.finished_at ? ` · ${e.run_meta.finished_at.slice(0, 10)}` : ""}`
      : "Not enriched yet",
    search: [a.name, a.handle, a.bio, roleShort, ...topics, ...affiliations.map((f) => f.text)].join(" ").toLowerCase(),
  };
}
