import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { requireOwner } from "./owner";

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

const enrichmentRow = v.object({
  handle: v.string(),
  model: v.string(),
  profile: v.any(),
  card: v.any(),
  review: v.optional(v.any()),
  enrichedAt: v.string(),
});

/** Store enriched profiles and the list-view card on each account. Returns a status per handle. */
export const upsertEnrichments = internalMutation({
  args: { rows: v.array(enrichmentRow) },
  handler: async (ctx, { rows }) => {
    const out: Record<string, string> = {};
    for (const a of rows) {
      const handleLc = a.handle.toLowerCase();
      const acct = await ctx.db.query("accounts").withIndex("by_handle", (q) => q.eq("handleLc", handleLc)).unique();
      if (!acct) {
        out[a.handle] = "no-account";
        continue;
      }
      await ctx.db.patch(acct._id, { card: a.card });
      const doc = await ctx.db.query("enrichments").withIndex("by_handle", (q) => q.eq("handleLc", handleLc)).unique();
      const row = { handleLc, model: a.model, profile: a.profile, review: a.review, enrichedAt: a.enrichedAt };
      if (doc) await ctx.db.replace(doc._id, row);
      else await ctx.db.insert("enrichments", row);
      out[a.handle] = "ok";
    }
    return out;
  },
});

/** For backfilling cards from stored profiles (scripts/import.mjs cards). */
export const enrichmentHandles = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("enrichments").paginate({ cursor, numItems: 100 });
    return { rows: page.page.map((e) => ({ handle: e.handleLc, profile: e.profile })), cursor: page.isDone ? null : page.continueCursor };
  },
});

export const setCards = internalMutation({
  args: { rows: v.array(v.object({ handle: v.string(), card: v.any() })) },
  handler: async (ctx, { rows }) => {
    let missing = 0;
    for (const r of rows) {
      const acct = await ctx.db.query("accounts").withIndex("by_handle", (q) => q.eq("handleLc", r.handle.toLowerCase())).unique();
      if (acct) await ctx.db.patch(acct._id, { card: r.card });
      else missing++;
    }
    return { missing };
  },
});

/** One account's full enriched profile, loaded when someone opens it. */
export const profile = query({
  args: { handle: v.string() },
  handler: async (ctx, { handle }) => {
    await requireOwner(ctx);
    const doc = await ctx.db
      .query("enrichments")
      .withIndex("by_handle", (q) => q.eq("handleLc", handle.toLowerCase()))
      .unique();
    return doc?.profile ?? null;
  },
});

/** Every current account with its enrichment card. Full profiles come from `profile`. */
export const directory = query({
  args: {},
  handler: async (ctx) => {
    await requireOwner(ctx);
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
        card: a.card ?? null,
      }));
    accounts.sort(
      (x, y) =>
        Number(!x.card) - Number(!y.card) ||
        (y.card?.followers ?? 0) - (x.card?.followers ?? 0) ||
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
