export type Confidence = "high" | "medium" | "low";

/** One account Jason follows, or that follows him, or both. */
export interface Account {
  handle: string;
  name: string;
  bio: string;
  avatar_url: string;
  is_onco: boolean;
  /** oncology, biotech, ai, software, climate, politics-media, investing, other. */
  field: string | null;
  kind: string | null;
  i_follow: boolean;
  follows_me: boolean;
  /** Summary of the enrichment for the list; null if not enriched. */
  card: Card | null;
  /** Full profile, loaded when the account is opened. */
  enrichment?: Enrichment | null;
}

export interface Card {
  role: string | null;
  conf: Confidence | null;
  line: string;
  topics: string[];
  affs: string[];
  followers: number | null;
}

/** Enriched profile, in the pilot's schema (see scripts/enrichment-schema.json). */
export interface Enrichment {
  handle: string;
  display_name: string;
  one_line_bio: string;
  current_roles: Role[];
  past_roles: PastRole[];
  affiliations: Affiliation[];
  topics: { topic: string; evidence: string[]; confidence: Confidence }[];
  notable_tweets: {
    url: string;
    date: string;
    likes: number | null;
    summary: string;
    why_notable: string;
  }[];
  unknowns: string[];
  sources: { url: string; title: string; kind: string }[];
  run_meta: { model: string; finished_at?: string; pages_opened?: number; notes?: string };
  /** X follower count when the seed was built. */
  followers?: number;
}

export interface Role {
  title: string;
  organization: string;
  since?: string | null;
  confidence: Confidence;
  sources: string[];
  /** Set when a person checked or corrected the fact by hand. */
  note?: string;
}

export interface PastRole {
  title: string;
  organization: string;
  years?: string | null;
  confidence: Confidence;
  sources: string[];
}

export interface Affiliation {
  name: string;
  kind: string;
  role?: string | null;
  confidence: Confidence;
  sources: string[];
  note?: string;
}
