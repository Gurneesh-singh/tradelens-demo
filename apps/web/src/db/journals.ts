import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import {
  JOURNAL_QUESTION_VERSION,
  JournalValidationError,
  type JournalAnswer,
  type JournalSessionRecord,
  type SaveJournalSessionInput,
  validateJournalSessionInput,
} from "../domain/journal";

function rowsToSessions(sessionRows: Record<string, unknown>[], answerRows: Record<string, unknown>[]): JournalSessionRecord[] {
  const answersBySession = new Map<string, JournalAnswer[]>();
  for (const row of answerRows) {
    const sessionId = String(row.session_id);
    const answers = answersBySession.get(sessionId) ?? [];
    answers.push({
      questionKey: String(row.question_key) as JournalAnswer["questionKey"],
      responseStatus: String(row.response_status) as JournalAnswer["responseStatus"],
      answerText: row.answer_text === null ? null : String(row.answer_text),
    });
    answersBySession.set(sessionId, answers);
  }
  return sessionRows.map((row) => ({
    id: String(row.id),
    positionId: String(row.position_id),
    stage: String(row.stage) as JournalSessionRecord["stage"],
    status: String(row.status) as JournalSessionRecord["status"],
    questionVersion: String(row.question_version),
    currentStep: Number(row.current_step),
    answers: answersBySession.get(String(row.id)) ?? [],
    createdAtUtc: String(row.created_at_utc),
    updatedAtUtc: String(row.updated_at_utc),
    confirmedAtUtc: row.confirmed_at_utc === null ? null : String(row.confirmed_at_utc),
  }));
}

export async function listJournalSessions(client: Client, userId: string): Promise<JournalSessionRecord[]> {
  const sessions = await client.execute({
    sql: `SELECT js.* FROM journal_sessions js
      JOIN positions p ON p.id = js.position_id
      JOIN accounts a ON a.id = p.account_id
      WHERE a.user_id = ?
      ORDER BY js.updated_at_utc DESC, js.id DESC`,
    args: [userId],
  });
  if (!sessions.rows.length) return [];
  const ids = sessions.rows.map((row) => String(row.id));
  const placeholders = ids.map(() => "?").join(", ");
  const answers = await client.execute({
    sql: `SELECT * FROM journal_answers WHERE session_id IN (${placeholders}) ORDER BY updated_at_utc, question_key`,
    args: ids,
  });
  return rowsToSessions(sessions.rows as Record<string, unknown>[], answers.rows as Record<string, unknown>[]);
}

export async function saveJournalSession(client: Client, rawInput: SaveJournalSessionInput, userId: string): Promise<JournalSessionRecord> {
  const input = validateJournalSessionInput(rawInput);
  const now = new Date().toISOString();
  const transaction = await client.transaction("write");
  let sessionId = "";
  try {
    const positionResult = await transaction.execute({
      sql: `SELECT p.status FROM positions p JOIN accounts a ON a.id = p.account_id WHERE p.id = ? AND a.user_id = ? LIMIT 1`,
      args: [input.positionId, userId],
    });
    if (!positionResult.rows.length) throw new JournalValidationError("This position is not available in your workspace.");
    if (input.stage === "exit" && String(positionResult.rows[0].status) !== "closed") throw new JournalValidationError("The exit interview is available only after the position is closed.");

    const existingResult = await transaction.execute({
      sql: "SELECT id, status, created_at_utc FROM journal_sessions WHERE position_id = ? AND stage = ? LIMIT 1",
      args: [input.positionId, input.stage],
    });
    const existing = existingResult.rows[0];
    sessionId = existing ? String(existing.id) : randomUUID();
    if (existing && String(existing.status) === "confirmed" && input.status === "draft") throw new JournalValidationError("A confirmed journal cannot be changed back into a draft.");
    const confirmedAtUtc = input.status === "confirmed" ? now : null;
    if (existing) {
      await transaction.execute({
        sql: `UPDATE journal_sessions SET status = ?, question_version = ?, current_step = ?, updated_at_utc = ?, confirmed_at_utc = ? WHERE id = ?`,
        args: [input.status, JOURNAL_QUESTION_VERSION, input.currentStep, now, confirmedAtUtc, sessionId],
      });
      await transaction.execute({ sql: "DELETE FROM journal_answers WHERE session_id = ?", args: [sessionId] });
    } else {
      await transaction.execute({
        sql: `INSERT INTO journal_sessions (id, position_id, stage, status, question_version, current_step, created_at_utc, updated_at_utc, confirmed_at_utc)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [sessionId, input.positionId, input.stage, input.status, JOURNAL_QUESTION_VERSION, input.currentStep, now, now, confirmedAtUtc],
      });
    }
    for (const answer of input.answers) {
      await transaction.execute({
        sql: `INSERT INTO journal_answers (session_id, question_key, response_status, answer_text, updated_at_utc) VALUES (?, ?, ?, ?, ?)`,
        args: [sessionId, answer.questionKey, answer.responseStatus, answer.answerText, now],
      });
    }

    const exitConfirmed = input.stage === "exit" && input.status === "confirmed"
      ? true
      : Boolean((await transaction.execute({ sql: "SELECT 1 FROM journal_sessions WHERE position_id = ? AND stage = 'exit' AND status = 'confirmed' LIMIT 1", args: [input.positionId] })).rows.length);
    const entryConfirmed = input.stage === "entry" && input.status === "confirmed"
      ? true
      : Boolean((await transaction.execute({ sql: "SELECT 1 FROM journal_sessions WHERE position_id = ? AND stage = 'entry' AND status = 'confirmed' LIMIT 1", args: [input.positionId] })).rows.length);
    const positionStatus = String(positionResult.rows[0].status);
    const reviewStatus = entryConfirmed && (positionStatus === "open" || exitConfirmed) ? "complete" : "pending";
    await transaction.execute({
      sql: "UPDATE positions SET review_status = ?, updated_at_utc = ? WHERE id = ?",
      args: [reviewStatus, now, input.positionId],
    });
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  } finally {
    transaction.close();
  }
  const sessions = await listJournalSessions(client, userId);
  const saved = sessions.find((session) => session.id === sessionId);
  if (!saved) throw new Error("The journal could not be reloaded after saving.");
  return saved;
}
