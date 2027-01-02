import type { AuthConfig } from "convex/server";

// Clerk's Frontend API URL, and the "convex" JWT template in the Clerk instance.
export default {
  providers: [{ domain: process.env.CLERK_JWT_ISSUER_DOMAIN!, applicationID: "convex" }],
} satisfies AuthConfig;
