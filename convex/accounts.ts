import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";

const listArg = v.union(v.literal("following"), v.literal("followers"));

/** Upsert one batch of a list export. Run by scripts/import.mjs through `convex run`. */
export const upsertList = internalMutation({
  args: {
    list: listArg,
    fetchedAt: v.number(),
    rows: v.array(v.object({ h: v.string(), name: v.string(), bio: v.string(), av: v.string(), pos: v.number() })),
  },
  handler: async (ctx, { list, fetchedAt, rows }) => {
    for (const r of rows) {
      const handleLc = r.h.toLowerCase();
      // Larger avatar than X's 48px list size.
      const avatarUrl = r.av.replace(/_(normal|x96|bigger)\./, "_200x200.");
      const rel =
        list === "following"
          ? { iFollow: true, followingPos: r.pos, seenFollowingAt: fetchedAt }
          : { followsMe: true, followerPos: r.pos, seenFollowerAt: fetchedAt };
      const doc = await ctx.db.query("accounts").withIndex("by_handle", (q) => q.eq("handleLc", handleLc)).unique();
      if (doc) await ctx.db.patch(doc._id, { handle: r.h, name: r.name, bio: r.bio, avatarUrl, ...rel });
      else
        await ctx.db.insert("accounts", {
          handleLc,
          handle: r.h,
          name: r.name,
          bio: r.bio,
          avatarUrl,
          iFollow: false,
          followsMe: false,
          ...rel,
        });
    }
  },
});

/** After a full list run: clear the relationship for accounts that run did not see. */
export const finishList = internalMutation({
  args: { list: listArg, fetchedAt: v.number() },
  handler: async (ctx, { list, fetchedAt }) => {
    let count = 0;
    let dropped = 0;
    for (const a of await ctx.db.query("accounts").collect()) {
      const seen = list === "following" ? a.seenFollowingAt : a.seenFollowerAt;
      const has = list === "following" ? a.iFollow : a.followsMe;
      if (seen === fetchedAt) count++;
      else if (has) {
        await ctx.db.patch(a._id, list === "following" ? { iFollow: false } : { followsMe: false });
        dropped++;
      }
    }
    await ctx.db.insert("snapshots", { list, count, fetchedAt });
    return { count, dropped };
  },
});

export const setOnco = internalMutation({
  args: { rows: v.array(v.object({ h: v.string(), onco: v.boolean(), kind: v.string(), reason: v.string() })) },
  handler: async (ctx, { rows }) => {
    let missing = 0;
    for (const r of rows) {
      const doc = await ctx.db
        .query("accounts")
        .withIndex("by_handle", (q) => q.eq("handleLc", r.h.toLowerCase()))
        .unique();
      if (!doc) {
        missing++;
        continue;
      }
      // Only positive reasons are stored: a negative reason can quote personal health details from a bio.
      if (r.onco) await ctx.db.patch(doc._id, { isOnco: true, oncoKind: r.kind, oncoReason: r.reason });
      else if (!doc.isOnco) await ctx.db.patch(doc._id, { isOnco: false, oncoKind: undefined, oncoReason: undefined });
    }
    return { missing };
  },
});

/** Field tags from a bio classifier: {h, field, kind, onco} per row. Never clears an onco flag set elsewhere. */
export const setFields = internalMutation({
  args: { rows: v.array(v.object({ h: v.string(), field: v.string(), kind: v.string(), onco: v.boolean() })) },
  handler: async (ctx, { rows }) => {
    let missing = 0;
    for (const r of rows) {
      const doc = await ctx.db
        .query("accounts")
        .withIndex("by_handle", (q) => q.eq("handleLc", r.h.toLowerCase()))
        .unique();
      if (!doc) {
        missing++;
        continue;
      }
      await ctx.db.patch(doc._id, { field: r.field, kind: r.kind, ...(r.onco ? { isOnco: true } : {}) });
    }
    return { missing };
  },
});

/** Clear the oncology flag by hand, e.g. for a bio that is about personal illness. */
export const clearOnco = internalMutation({
  args: { handles: v.array(v.string()), field: v.optional(v.string()) },
  handler: async (ctx, { handles, field }) => {
    for (const h of handles) {
      const doc = await ctx.db.query("accounts").withIndex("by_handle", (q) => q.eq("handleLc", h.toLowerCase())).unique();
      if (doc) await ctx.db.patch(doc._id, { isOnco: false, oncoKind: undefined, oncoReason: undefined, ...(field ? { field } : {}) });
    }
  },
});

export const upsertEnrichment = internalMutation({
  args: { handle: v.string(), model: v.string(), profile: v.any(), review: v.optional(v.any()), enrichedAt: v.string() },
  handler: async (ctx, a) => {
    const handleLc = a.handle.toLowerCase();
    const acct = await ctx.db.query("accounts").withIndex("by_handle", (q) => q.eq("handleLc", handleLc)).unique();
    if (!acct) return "no-account";
    if (!acct.isOnco) await ctx.db.patch(acct._id, { isOnco: true });
    const doc = await ctx.db.query("enrichments").withIndex("by_handle", (q) => q.eq("handleLc", handleLc)).unique();
    const row = { handleLc, model: a.model, profile: a.profile, review: a.review, enrichedAt: a.enrichedAt };
    if (doc) await ctx.db.replace(doc._id, row);
    else await ctx.db.insert("enrichments", row);
    return "ok";
  },
});

/** Everything the directory page shows: every current account, with its enrichment. */
export const directory = query({
  args: {},
  handler: async (ctx) => {
    const enr = new Map((await ctx.db.query("enrichments").collect()).map((e) => [e.handleLc, e.profile]));
    const accounts = (await ctx.db.query("accounts").collect())
      .filter((a) => (a.iFollow || a.followsMe) && a.kind !== "spam")
      .map((a) => ({
        handle: a.handle,
        name: a.name,
        bio: a.bio,
        avatar_url: a.avatarUrl,
        is_onco: Boolean(a.isOnco),
        field: a.field ?? null,
        kind: a.kind ?? null,
        i_follow: a.iFollow,
        follows_me: a.followsMe,
        pos: Math.min(a.followingPos ?? Infinity, a.followerPos ?? Infinity),
        enrichment: enr.get(a.handleLc) ?? null,
      }));
    accounts.sort(
      (x, y) =>
        Number(!x.enrichment) - Number(!y.enrichment) ||
        (y.enrichment?.followers ?? 0) - (x.enrichment?.followers ?? 0) ||
        x.pos - y.pos,
    );
    const snaps: Record<string, { count: number; fetchedAt: number } | null> = {};
    for (const list of ["following", "followers"] as const) {
      const s = await ctx.db
        .query("snapshots")
        .withIndex("by_list", (q) => q.eq("list", list))
        .order("desc")
        .first();
      snaps[list] = s ? { count: s.count, fetchedAt: s.fetchedAt } : null;
    }
    return { accounts: accounts.map(({ pos: _pos, ...a }) => a), snapshots: snaps };
  },
});
