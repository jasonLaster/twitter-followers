"use client";

import { ConvexProvider, ConvexReactClient, useQuery } from "convex/react";
import { useMemo } from "react";
import Directory from "@/components/Directory";
import { api } from "@/convex/_generated/api";
import type { Account } from "@/types/types";

const fmt = (ms?: number) =>
  ms ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "unknown";

function Live() {
  const data = useQuery(api.accounts.directory, {});
  const snapshot = useMemo(
    () => ({ following: fmt(data?.snapshots.following?.fetchedAt), followers: fmt(data?.snapshots.followers?.fetchedAt) }),
    [data],
  );
  if (!data) return <div className="empty-state" style={{ padding: 48 }}>Loading the directory…</div>;
  return <Directory accounts={data.accounts as Account[]} snapshot={snapshot} />;
}

/** The directory reads straight from Convex in the browser, so the page itself is static. */
export default function DirectoryLive() {
  const client = useMemo(() => new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!), []);
  return (
    <ConvexProvider client={client}>
      <Live />
    </ConvexProvider>
  );
}
