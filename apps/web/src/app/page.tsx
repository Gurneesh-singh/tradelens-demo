import { Suspense } from "react";
import { connection } from "next/server";
import { client } from "@/db/client";
import { listPositions } from "@/db/positions";
import { listGrowwImportHistory } from "@/db/groww-import";
import { PositionWorkspace } from "./position-workspace";
import { getCurrentUser } from "@/auth";
import { AuthScreen } from "./auth-screen";
import { listJournalSessions } from "@/db/journals";

async function ConnectedWorkspace() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return <AuthScreen />;
  const [actualPositions, simulationPositions, importHistory, journals] = await Promise.all([
    listPositions(client, "actual", user.id),
    listPositions(client, "simulation", user.id),
    listGrowwImportHistory(client, user.id),
    listJournalSessions(client, user.id),
  ]);
  return <PositionWorkspace user={user} initialPositions={{ actual: actualPositions, simulation: simulationPositions }} initialImportHistory={importHistory} initialJournals={journals} />;
}

export default function Home() {
  return <Suspense fallback={<main className="workspace-loading">Opening the local TradeLens workspace…</main>}><ConnectedWorkspace /></Suspense>;
}
