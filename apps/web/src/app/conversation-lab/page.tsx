import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth";
import { client } from "@/db/client";
import { listJournalSessions } from "@/db/journals";
import { listPositions } from "@/db/positions";
import { ConversationLabClient, type ConversationLabPosition } from "./conversation-lab-client";

async function ConnectedConversationLab() {
  await connection();
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const [actual, simulation, journals] = await Promise.all([
    listPositions(client, "actual", user.id),
    listPositions(client, "simulation", user.id),
    listJournalSessions(client, user.id),
  ]);
  const positions: ConversationLabPosition[] = [...actual, ...simulation].map((position) => ({
    id: position.id,
    label: `${position.displayName ?? position.symbol} · ${position.direction} · ${position.status}`,
    status: position.status,
    account: position.account,
  }));
  return <ConversationLabClient positions={positions} initialJournals={journals} />;
}

export default function ConversationLabPage() {
  return <Suspense fallback={<main className="workspace-loading">Opening the local Conversation Lab…</main>}><ConnectedConversationLab /></Suspense>;
}
