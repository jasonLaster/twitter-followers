import { ownerOnly } from "@/lib/private-gate";

export default ownerOnly();

// The directory itself is read from Convex, which checks the same sign-in
// (convex/owner.ts). This gate covers the page.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
