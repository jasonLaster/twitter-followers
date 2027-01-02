import { clerkClient, clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Owner-only gate for private sites. The same file is used by the blog, EBI,
 * followers and bonds.
 *
 * Signing in is not enough, because anyone with a Google account can do that.
 * The account also needs a verified address in PRIVATE_APPS_ALLOWED_EMAILS.
 * If that variable is missing, nobody gets in.
 */
const CACHE_MS = 60_000;
const cache = new Map<string, { allowed: boolean; until: number }>();

export function parseAllowedEmails(value: string | undefined) {
  return new Set(
    (value ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

type Address = {
  emailAddress: string;
  verification: { status: string } | null;
};

export function hasAllowedAddress(addresses: Address[], allowed: Set<string>) {
  return addresses.some(
    (address) =>
      address.verification?.status === "verified" &&
      allowed.has(address.emailAddress.toLowerCase()),
  );
}

export async function isOwner(userId: string) {
  const hit = cache.get(userId);
  if (hit && hit.until > Date.now()) return hit.allowed;
  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  const allowed = hasAllowedAddress(
    user.emailAddresses,
    parseAllowedEmails(process.env.PRIVATE_APPS_ALLOWED_EMAILS),
  );
  cache.set(userId, { allowed, until: Date.now() + CACHE_MS });
  return allowed;
}

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

const deniedPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No access</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0 24px}main{max-width:360px}h1{font-size:20px;margin:0 0 8px}</style><main><h1>This account doesn’t have access</h1><p>You’ve been signed out.</p><p><a href="/">Back to the home page</a></p></main></html>`;

/**
 * The blog's /sign-in page serves every app. Clerk's own redirect helper adds
 * this site's development browser ID to the URL, which would replace the
 * blog's and sign the owner out, so build the URL here.
 */
function signInRedirect(signInUrl: string, request: NextRequest) {
  const { nextUrl, headers } = request;
  const host = headers.get("x-forwarded-host") ?? nextUrl.host;
  const protocol =
    headers.get("x-forwarded-proto") ?? nextUrl.protocol.replace(":", "");
  const target = new URL(signInUrl);
  target.searchParams.set(
    "redirect_url",
    `${protocol}://${host}${nextUrl.pathname}${nextUrl.search}`,
  );
  return NextResponse.redirect(target);
}

/** Protects every route that the app's proxy matcher covers. */
export function ownerOnly() {
  return clerkMiddleware(async (auth, request) => {
    const { userId, sessionId, redirectToSignIn } = await auth();
    const path = request.nextUrl.pathname;
    const isPage = !path.startsWith("/api/") && !path.startsWith("/_next/");

    if (!userId) {
      const signInUrl = process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL;
      if (isPage && signInUrl) return signInRedirect(signInUrl, request);
      // Local development has no shared page, so use Clerk's hosted one.
      if (isPage) return redirectToSignIn();
      return NextResponse.json(
        { error: "Sign in required" },
        { status: 401, headers: privateHeaders },
      );
    }

    if (!(await isOwner(userId))) {
      // End the session so the next visit can choose a different account.
      if (isPage && sessionId) {
        const client = await clerkClient();
        await client.sessions.revokeSession(sessionId);
      }
      return new NextResponse(deniedPage, {
        status: 403,
        headers: { ...privateHeaders, "Content-Type": "text/html; charset=utf-8" },
      });
    }

    const response = NextResponse.next();
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  });
}
