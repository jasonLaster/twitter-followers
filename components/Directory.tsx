"use client";

import { useEffect, useMemo, useState } from "react";
import { FixedSizeList, ListChildComponentProps } from "react-window";
import AutoSizer from "react-virtualized-auto-sizer";
import type { Account, Confidence } from "@/types/types";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Enrichment } from "@/types/types";
import { TOPIC_FILTERS, cardView, toView, type AccountView, type Fact } from "@/lib/view";

const CONF_LABEL: Record<Confidence, string> = { high: "High", medium: "Medium", low: "Unverified" };

function Glyph({ level }: { level: Confidence }) {
  if (level === "high")
    return (
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    );
  if (level === "medium")
    return (
      <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="12" cy="12" r="6" />
      </svg>
    );
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function Chip({ level, suffix = "", iconOnly = false }: { level: Confidence; suffix?: string; iconOnly?: boolean }) {
  return (
    <span className={`conf-chip is-stamped conf-${level}${iconOnly ? " is-icon-only" : ""}`} title={`Confidence: ${CONF_LABEL[level]}`}>
      <Glyph level={level} />
      {!iconOnly && <span>{CONF_LABEL[level] + suffix}</span>}
    </span>
  );
}

function Avatar({ v, size }: { v: AccountView; size: number }) {
  const initials = v.name.replace(/\b(Dr|MD|PhD)\b\.?|,/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const [broken, setBroken] = useState(false);
  return (
    <span className="avatar-mono" style={{ width: size, height: size, overflow: "hidden" }} aria-hidden="true">
      {v.avatarUrl && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={v.avatarUrl} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        initials || "?"
      )}
    </span>
  );
}

function FactRow({ f, showUnverified }: { f: Fact; showUnverified: boolean }) {
  if (!showUnverified && f.confidence === "low") return null;
  return (
    <div className={`fact-item${f.confidence === "low" ? " is-unverified" : ""}`}>
      <div className="fact-main">
        <Chip level={f.confidence} />
        <div>
          <div className="fact-text">{f.text}</div>
          {f.note && <span className="fact-note">{f.note}</span>}
        </div>
      </div>
      {f.sourceUrl ? (
        <a href={f.sourceUrl} target="_blank" rel="noopener noreferrer" className="source-link">
          {f.sourceLabel}
        </a>
      ) : (
        <span className="source-link">no source</span>
      )}
    </div>
  );
}

/** Loads the full profile for the open account, then renders it. */
function DossierLoader({ a, showUnverified }: { a: Account; showUnverified: boolean }) {
  const profile = useQuery(api.accounts.profile, a.card ? { handle: a.handle } : "skip") as Enrichment | null | undefined;
  const v = useMemo(() => (profile ? toView({ ...a, enrichment: profile }) : cardView(a)), [a, profile]);
  return <Dossier v={v} showUnverified={showUnverified} loading={Boolean(a.card) && profile === undefined} />;
}

function Dossier({ v, showUnverified, loading }: { v: AccountView; showUnverified: boolean; loading: boolean }) {
  const enriched = v.roles.length > 0 || v.topics.length > 0;
  return (
    <>
      <div className="dossier-head">
        <div className="dossier-identity">
          <Avatar v={v} size={52} />
          <div>
            <h1 className="dossier-name">{v.name}</h1>
            <div className="dossier-sub">
              <a href={`https://x.com/${v.handle}`} target="_blank" rel="noopener noreferrer">@{v.handle}</a>
            </div>
          </div>
        </div>
        <div className="dossier-meta-right">
          {v.confidence && <Chip level={v.confidence} suffix=" confidence" />}
          {v.followers && <span className="dossier-followers">{v.followers} followers</span>}
        </div>
      </div>

      {loading && <p className="fact-note" style={{ padding: "16px 0" }}>Loading profile…</p>}
      {!enriched && !loading && (
        <section className="dossier-section">
          <div className="section-head"><h2 className="section-title">Bio</h2></div>
          <p className="fact-text">{v.bio || "No bio."}</p>
          <p className="fact-note" style={{ marginTop: 12 }}>
            This account hasn&apos;t been enriched yet.
          </p>
        </section>
      )}

      {enriched && !loading && (
        <>
          {v.summary && (
            <section className="dossier-section">
              <p className="fact-text">{v.summary}</p>
            </section>
          )}
          <section className="dossier-section">
            <div className="section-head"><h2 className="section-title">Current role &amp; employer</h2></div>
            {v.roles.length > 0 ? (
              <div className="fact-list">{v.roles.map((f, i) => <FactRow key={i} f={f} showUnverified={showUnverified} />)}</div>
            ) : (
              <p className="fact-note">No current role confirmed.</p>
            )}
          </section>
          {v.affiliations.length > 0 && (
            <section className="dossier-section">
              <div className="section-head"><h2 className="section-title">Affiliations &amp; editorial boards</h2></div>
              <div className="fact-list">{v.affiliations.map((f, i) => <FactRow key={i} f={f} showUnverified={showUnverified} />)}</div>
            </section>
          )}
          {v.topics.length > 0 && (
            <section className="dossier-section">
              <div className="section-head"><h2 className="section-title">Topics posted</h2></div>
              <div className="topic-list">{v.topics.map((t) => <span key={t} className="topic-tag">{t}</span>)}</div>
            </section>
          )}
          {v.posts.length > 0 && (
            <section className="dossier-section">
              <div className="section-head">
                <h2 className="section-title">Notable posts</h2>
                <a href={`https://x.com/${v.handle}`} target="_blank" rel="noopener noreferrer" className="section-link">View on X ↗</a>
              </div>
              <div className="post-list">
                {v.posts.map((p) => (
                  <a key={p.url} href={p.url} target="_blank" rel="noopener noreferrer" className="post-row">
                    <div className="post-body">
                      <div className="post-excerpt">{p.excerpt}</div>
                      <div className="post-citation">{p.citation}</div>
                    </div>
                    <span className="post-date">{p.date}</span>
                  </a>
                ))}
              </div>
            </section>
          )}
          {showUnverified && v.unknowns.length > 0 && (
            <section className="dossier-section">
              <div className="section-head"><h2 className="section-title">Could not confirm</h2></div>
              <ul className="fact-note" style={{ paddingLeft: 18, display: "grid", gap: 4 }}>
                {v.unknowns.map((u, i) => <li key={i}>{u}</li>)}
              </ul>
            </section>
          )}
        </>
      )}
      <div className="provenance-bar">
        <span>{v.provenance}</span>
      </div>
    </>
  );
}

type Rel = "Everyone" | "I follow" | "Follow me" | "Mutual";
const RELS: Rel[] = ["Everyone", "I follow", "Follow me", "Mutual"];
const relOk = (a: Account, r: Rel) =>
  r === "Everyone" ||
  (r === "I follow" && a.i_follow) ||
  (r === "Follow me" && a.follows_me) ||
  (r === "Mutual" && a.i_follow && a.follows_me);

const FIELDS: [string, string][] = [
  ["oncology", "Oncology"],
  ["biotech", "Biotech & medicine"],
  ["ai", "AI"],
  ["software", "Software"],
  ["climate", "Climate"],
  ["politics-media", "Politics & media"],
  ["investing", "Investing"],
  ["other", "Other"],
];

export default function Directory({
  accounts,
  snapshot,
}: {
  accounts: Account[];
  snapshot: { following: string; followers: string };
}) {
  const views = useMemo(() => accounts.map(cardView), [accounts]);
  const byId = useMemo(() => new Map(accounts.map((a) => [a.handle.toLowerCase(), a])), [accounts]);
  const [rel, setRel] = useState<Rel>("Everyone");
  const [field, setField] = useState<string>("all");
  const oncoCount = useMemo(() => accounts.filter((a) => a.is_onco).length, [accounts]);
  const enrichedCount = useMemo(() => accounts.filter((a) => a.card).length, [accounts]);
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<string>("All");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [showUnverified, setShowUnverified] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(() => accounts.find((a) => a.card)?.handle.toLowerCase() ?? views[0]?.id ?? "");
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const t = document.documentElement.getAttribute("data-theme");
    if (t === "dark" || t === "light") setTheme(t);
  }, []);
  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch {}
  };

  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return views.filter((v) => {
      const a = byId.get(v.id);
      if (a && !relOk(a, rel)) return false;
      if (field !== "all" && (a?.field ?? "other") !== field) return false;
      if (topic === "Enriched" && !a?.card) return false;
      if (topic === "Oncology" && !a?.is_onco) return false;
      if (!["All", "Enriched", "Oncology"].includes(topic) && !v.tags.includes(topic)) return false;
      if (verifiedOnly && v.confidence !== "high") return false;
      return terms.every((t) => v.search.includes(t));
    });
  }, [views, byId, rel, field, query, topic, verifiedOnly]);

  const counts = useMemo(() => Object.fromEntries(TOPIC_FILTERS.map(([n]) => [n, views.filter((v) => v.tags.includes(n)).length])), [views]);
  const selected = views.find((v) => v.id === selectedId) ?? filtered[0];

  const Row = ({ index, style }: ListChildComponentProps) => {
    const v = filtered[index];
    return (
      <li style={style} className={`account-row is-visible${v.id === selected?.id ? " is-selected" : ""}`}>
        <button type="button" className="row-person" onClick={() => setSelectedId(v.id)} aria-label={`Show ${v.name}`} style={{ textAlign: "left", width: "100%" }}>
          <Avatar v={v} size={34} />
          <span className="row-info">
            <span className="row-name-line">
              <span className="row-name">{v.name}</span>
              <span className="row-handle">@{v.handle}</span>
            </span>
            <span className="row-role">{v.roleShort}</span>
          </span>
        </button>
        <span className="row-followers">{v.followers}</span>
        <span className="row-conf">{v.confidence && <Chip level={v.confidence} iconOnly />}</span>
      </li>
    );
  };

  const relCounts = useMemo(
    () => Object.fromEntries(RELS.map((r) => [r, accounts.filter((a) => relOk(a, r)).length])),
    [accounts],
  );
  const fieldCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const a of accounts) if (relOk(a, rel)) c[a.field ?? "other"] = (c[a.field ?? "other"] ?? 0) + 1;
    return c;
  }, [accounts, rel]);
  const pills = [["All", views.length], ["Oncology", oncoCount], ["Enriched", enrichedCount], ...TOPIC_FILTERS.map(([n]) => [n, counts[n]])] as [string, number][];

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand">Jason&apos;s followers</span>
          <span className="brand-meta">
            {relCounts["I follow"].toLocaleString("en-US")} following · {relCounts["Follow me"].toLocaleString("en-US")} followers · {enrichedCount} enriched
          </span>
        </div>
        <div className="topbar-right">
          <span className="updated-stamp">Lists from {snapshot.following === snapshot.followers ? snapshot.following : `${snapshot.following} / ${snapshot.followers}`}</span>
          <button className="theme-btn" type="button" onClick={toggleTheme} aria-label="Toggle light and dark theme">
            {theme === "light" ? "Dark" : "Light"}
          </button>
        </div>
      </header>

      <main className="shell">
        <section className="controls" aria-label="Search and filter">
          <div className="search-row">
            <div className="search-wrap">
              <label htmlFor="search" className="sr-only">Search</label>
              <input id="search" type="search" className="search-input" placeholder="Search by name, @handle, institution, topic…" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
            </div>
            <div className="ver-toggle-group">
              <button type="button" className={`pill${verifiedOnly ? " is-active" : ""}`} aria-pressed={verifiedOnly} onClick={() => setVerifiedOnly(!verifiedOnly)}>High confidence only</button>
              <button type="button" className={`pill${showUnverified ? " is-active" : ""}`} aria-pressed={showUnverified} onClick={() => setShowUnverified(!showUnverified)}>Show unverified</button>
            </div>
          </div>
          <div className="filter-row" role="group" aria-label="Filter by relationship">
            {RELS.map((r) => (
              <button key={r} type="button" className={`pill${rel === r ? " is-active" : ""}`} aria-pressed={rel === r} onClick={() => setRel(r)}>
                {r} <span className="pill-count">{relCounts[r].toLocaleString("en-US")}</span>
              </button>
            ))}
          </div>
          {accounts.some((a) => a.field) && (
            <div className="filter-row" role="group" aria-label="Filter by field">
              <button type="button" className={`pill${field === "all" ? " is-active" : ""}`} aria-pressed={field === "all"} onClick={() => setField("all")}>
                All fields
              </button>
              {FIELDS.map(([id, label]) => (
                <button key={id} type="button" className={`pill${field === id ? " is-active" : ""}`} aria-pressed={field === id} onClick={() => setField(id)}>
                  {label} <span className="pill-count">{(fieldCounts[id] ?? 0).toLocaleString("en-US")}</span>
                </button>
              ))}
            </div>
          )}
          <div className="filter-row" role="group" aria-label="Filter by topic">
            {pills.map(([n, c]) => (
              <button key={n} type="button" className={`pill${topic === n ? " is-active" : ""}`} aria-pressed={topic === n} onClick={() => setTopic(n)}>
                {n} <span className="pill-count">{c.toLocaleString("en-US")}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="workspace">
          <section className="directory-pane" aria-label="Accounts">
            <div className="list-head">
              <span>Account &amp; current role</span>
              <span className="col-right">Followers</span>
              <span className="col-center">Conf.</span>
            </div>
            <div style={{ flex: 1, minHeight: 320 }}>
              {filtered.length === 0 ? (
                <div className="empty-state">No accounts match.</div>
              ) : (
                <AutoSizer>
                  {({ height, width }) => (
                    <FixedSizeList height={height} width={width} itemCount={filtered.length} itemSize={64} innerElementType="ul">
                      {Row}
                    </FixedSizeList>
                  )}
                </AutoSizer>
              )}
            </div>
          </section>
          <aside className="dossier-pane" aria-label="Profile">
            {selected && byId.get(selected.id) ? <DossierLoader key={selected.id} a={byId.get(selected.id)!} showUnverified={showUnverified} /> : <div className="empty-state">Pick an account.</div>}
          </aside>
        </div>
      </main>
    </>
  );
}
