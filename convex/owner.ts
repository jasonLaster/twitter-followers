import type { Auth } from "convex/server";

/** Public queries are callable by anyone with the deployment URL, so each one must call this. */
export async function requireOwner(ctx: { auth: Auth }) {
  const identity = await ctx.auth.getUserIdentity();
  const allowed = (process.env.PRIVATE_APPS_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (!identity?.email || identity.emailVerified !== true || !allowed.includes(identity.email.toLowerCase()))
    throw new Error("Not authorized");
}
