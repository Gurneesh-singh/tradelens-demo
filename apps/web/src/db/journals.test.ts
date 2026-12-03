import { createClient, type Client } from "@libsql/client";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PositionInput } from "../domain/trades/position";
import { ENTRY_JOURNAL_QUESTIONS, EXIT_JOURNAL_QUESTIONS, type JournalAnswer } from "../domain/journal";
import { createPosition, ensureDemoWorkspace } from "./positions";
import { listJournalSessions, saveJournalSession } from "./journals";

let client: Client;

async function migrate(target: Client) {
  for (const name of ["0001_foundation.sql", "0002_completed_trades.sql", "0003_positions.sql", "0004_groww_imports.sql", "0005_remove_demo_positions.sql", "0006_review_queue.sql", "0007_auth_sessions.sql", "0008_legacy_demo_login.sql", "0009_allow_unknown_option_lot_size.sql", "0010_journal_interviews.sql"]) {
    await target.executeMultiple(await readFile(new URL(`../../migrations/${name}`, import.meta.url), "utf8"));
  }
}

const openInput: PositionInput = {
  account: "actual", status: "open", instrument: "stock", symbol: "TCS", underlying: "", expiry: "", strike: "", lotSize: "", optionType: "CE",
  direction: "long", quantity: "4", entryPrice: "100", exitPrice: "", charges: "2.75", entryTime: "2026-11-20T10:15", exitTime: "",
  reason: "", reflection: "",
};

const answered = (key: JournalAnswer["questionKey"], text = "Recorded answer"): JournalAnswer => ({ questionKey: key, responseStatus: "answered", answerText: text });

beforeEach(async () => {
  client = createClient({ url: "file::memory:" });
  await migrate(client);
  await ensureDemoWorkspace(client);
});

afterEach(() => client.close());

describe("guided journal persistence", () => {
  it("saves and resumes a draft before explicit confirmation", async () => {
    const position = await createPosition(client, openInput);
    const draft = await saveJournalSession(client, {
      positionId: position.id,
      stage: "entry",
      status: "draft",
      currentStep: 1,
      answers: [answered("entry_reason_trigger", "Breakout with volume")],
    }, "demo-user-aarav");
    expect(draft).toMatchObject({ positionId: position.id, stage: "entry", status: "draft", currentStep: 1 });
    expect((await listJournalSessions(client, "demo-user-aarav"))[0].answers[0].answerText).toBe("Breakout with volume");
  });

  it("confirms a complete entry interview and records skipped context explicitly", async () => {
    const position = await createPosition(client, openInput);
    const answers: JournalAnswer[] = ENTRY_JOURNAL_QUESTIONS.map((question) => question.key === "market_context"
      ? { questionKey: question.key, responseStatus: "skipped", answerText: null }
      : answered(question.key));
    const confirmed = await saveJournalSession(client, {
      positionId: position.id,
      stage: "entry",
      status: "confirmed",
      currentStep: ENTRY_JOURNAL_QUESTIONS.length,
      answers,
    }, "demo-user-aarav");
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.confirmedAtUtc).toBeTruthy();
    expect(confirmed.answers.find((answer) => answer.questionKey === "market_context")).toMatchObject({ responseStatus: "skipped", answerText: null });
    const review = await client.execute({ sql: "SELECT review_status FROM positions WHERE id = ?", args: [position.id] });
    expect(review.rows[0].review_status).toBe("complete");
  });

  it("rejects an exit interview for an open position", async () => {
    const position = await createPosition(client, openInput);
    await expect(saveJournalSession(client, {
      positionId: position.id,
      stage: "exit",
      status: "draft",
      currentStep: 0,
      answers: [],
    }, "demo-user-aarav")).rejects.toThrow(/only after.*closed/i);
  });

  it("keeps journal sessions isolated by authenticated owner", async () => {
    const position = await createPosition(client, openInput);
    await expect(saveJournalSession(client, {
      positionId: position.id,
      stage: "entry",
      status: "draft",
      currentStep: 0,
      answers: [],
    }, "another-user")).rejects.toThrow(/not available/i);
    expect(await listJournalSessions(client, "another-user")).toEqual([]);
  });

  it("completes a closed position review only after both stages are confirmed", async () => {
    const position = await createPosition(client, { ...openInput, status: "closed", exitPrice: "120", exitTime: "2026-11-20T11:15" });
    await saveJournalSession(client, {
      positionId: position.id,
      stage: "entry",
      status: "confirmed",
      currentStep: ENTRY_JOURNAL_QUESTIONS.length,
      answers: ENTRY_JOURNAL_QUESTIONS.map((question) => answered(question.key)),
    }, "demo-user-aarav");
    let review = await client.execute({ sql: "SELECT review_status FROM positions WHERE id = ?", args: [position.id] });
    expect(review.rows[0].review_status).toBe("pending");
    await saveJournalSession(client, {
      positionId: position.id,
      stage: "exit",
      status: "confirmed",
      currentStep: EXIT_JOURNAL_QUESTIONS.length,
      answers: EXIT_JOURNAL_QUESTIONS.map((question) => answered(question.key)),
    }, "demo-user-aarav");
    review = await client.execute({ sql: "SELECT review_status FROM positions WHERE id = ?", args: [position.id] });
    expect(review.rows[0].review_status).toBe("complete");
  });
});
