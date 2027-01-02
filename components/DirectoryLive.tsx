"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient, useConvexAuth, useQuery } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useMemo } from "react";
import Directory from "@/components/Directory";
import { api } from "@/convex/_generated/api";
import type { Account } from "@/types/types";

const fmt = (ms?: number) =>
  ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "unknown";

function Live() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const data = useQuery(api.accounts.directory, isAuthenticated ? {} : "skip");
  const snapshot = useMemo(
    () => ({ following: fmt(data?.snapshots.following?.fetchedAt), followers: fmt(data?.snapshots.followers?.fetchedAt) }),
    [data],
  );
  if (!isLoading && !isAuthenticated)
    return <div className="empty-state" style={{ padding: 48 }}>Your sign-in couldn’t be checked. Reload the page to try again.</div>;
  if (!data) return <div className="empty-state" style={{ padding: 48 }}>Loading the directory…</div>;
  return <Directory accounts={data.accounts as Account[]} snapshot={snapshot} />;
}

/** The directory reads straight from Convex in the browser, with the Clerk sign-in attached. */
export default function DirectoryLive() {
  const client = useMemo(() => new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!), []);
  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <Live />
    </ConvexProviderWithClerk>
  );
}
