import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  /** One X account that Jason follows, or that follows Jason, or both. */
  accounts: defineTable({
    handleLc: v.string(),
    handle: v.string(),
    name: v.string(),
    bio: v.string(),
    avatarUrl: v.string(),
    iFollow: v.boolean(),
    followsMe: v.boolean(),
    /** Order X listed them in (0 = most recent), per list. */
    followingPos: v.optional(v.number()),
    followerPos: v.optional(v.number()),
    /** Last time each list run saw this account (ms). */
    seenFollowingAt: v.optional(v.number()),
    seenFollowerAt: v.optional(v.number()),
    /** Field from the bio: oncology, biotech, ai, software, climate, politics-media, investing, other. */
    field: v.optional(v.string()),
    /** person, org or spam. */
    kind: v.optional(v.string()),
    isOnco: v.optional(v.boolean()),
    oncoKind: v.optional(v.string()),
    oncoReason: v.optional(v.string()),
    /** Small summary of the enrichment, for the list view (scripts/import.mjs toCard). */
    card: v.optional(v.any()),
  }).index("by_handle", ["handleLc"]),

  /** An enriched profile (scripts/enrichment-schema.json), after hand review. */
  enrichments: defineTable({
    handleLc: v.string(),
    model: v.string(),
    profile: v.any(),
    review: v.optional(v.any()),
    enrichedAt: v.string(),
  }).index("by_handle", ["handleLc"]),

  /** One row per list refresh, for the "updated" stamp. */
  snapshots: defineTable({
    list: v.union(v.literal("following"), v.literal("followers")),
    count: v.number(),
    fetchedAt: v.number(),
  }).index("by_list", ["list", "fetchedAt"]),
});
