"use server";

import { revalidatePath } from "next/cache";
import type { PositionInput, PositionRecord } from "@/domain/trades/position";
import { PositionValidationError } from "@/domain/trades/position";
import { client } from "@/db/client";
import { createPosition, getPosition, listPositions, setPositionReviewStatus, updatePosition } from "@/db/positions";
import {
  importGrowwWorkbook,
  inspectGrowwWorkbook,
  listGrowwImportHistory,
  type GrowwDirectionChoices,
  type GrowwImportHistoryRecord,
  type GrowwImportInspection,
  type GrowwImportSummary,
} from "@/db/groww-import";
import type { CompletedTradeInput, CompletedTradeRecord } from "@/domain/trades/completed-trade";
import { TradeValidationError } from "@/domain/trades/completed-trade";
import { createCompletedTrade } from "@/db/completed-trades";
import { GrowwImportError } from "@/domain/imports/groww-pnl";
import { requireUser } from "@/auth";
import { saveJournalSession } from "@/db/journals";
import { JournalValidationError, type JournalSessionRecord, type SaveJournalSessionInput } from "@/domain/journal";

export type SavePositionResult =
  | { ok: true; position: PositionRecord }
  | { ok: false; message: string; fieldErrors: Record<string, string> };

function failedResult(error: unknown): SavePositionResult {
  if (error instanceof PositionValidationError) {
    return { ok: false, message: error.message, fieldErrors: error.fieldErrors };
  }
  console.error("Unable to save position", error);
  return { ok: false, message: error instanceof Error ? error.message : "TradeLens could not save this position. Your entries are still on screen; please try again.", fieldErrors: {} };
}

export async function savePosition(input: PositionInput): Promise<SavePositionResult> {
  try {
    const user = await requireUser();
    const position = await createPosition(client, input, user.id);
    revalidatePath("/");
    return { ok: true, position };
  } catch (error) {
    return failedResult(error);
  }
}

export async function savePositionChanges(id: string, input: PositionInput): Promise<SavePositionResult> {
  try {
    const user = await requireUser();
    const position = await updatePosition(client, id, input, user.id);
    revalidatePath("/");
    return { ok: true, position };
  } catch (error) {
    return failedResult(error);
  }
}

export async function changePositionReviewStatus(id: string, command: "track" | "skip"): Promise<SavePositionResult> {
  try {
    const user = await requireUser();
    const position = await setPositionReviewStatus(client, id, command, user.id);
    revalidatePath("/");
    return { ok: true, position };
  } catch (error) {
    return failedResult(error);
  }
}

export type SaveGuidedJournalResult =
  | { ok: true; journal: JournalSessionRecord; position: PositionRecord; message: string }
  | { ok: false; message: string };

export async function saveGuidedJournal(input: SaveJournalSessionInput): Promise<SaveGuidedJournalResult> {
  try {
    const user = await requireUser();
    const journal = await saveJournalSession(client, input, user.id);
    const position = await getPosition(client, input.positionId, user.id);
    if (!position) return { ok: false, message: "The linked position could not be reloaded." };
    revalidatePath("/");
    return {
      ok: true,
      journal,
      position,
      message: input.status === "confirmed" ? "Journal confirmed and linked to this position." : "Journal draft saved. You can continue later.",
    };
  } catch (error) {
    if (error instanceof JournalValidationError) return { ok: false, message: error.message };
    console.error("Unable to save guided journal", error);
    return { ok: false, message: "TradeLens could not save this journal. Your answers remain on screen; please try again." };
  }
}

export type PreviewGrowwReportResult =
  | { ok: true; inspection: GrowwImportInspection }
  | { ok: false; message: string };

const maxGrowwReportBytes = 2 * 1024 * 1024;

export async function previewGrowwReport(formData: FormData): Promise<PreviewGrowwReportResult> {
  const report = formData.get("report");
  if (!(report instanceof File) || report.size === 0) return { ok: false, message: "Choose a Groww Stocks or F&O P&L Excel file." };
  if (!report.name.toLowerCase().endsWith(".xlsx")) return { ok: false, message: "Upload the original .xlsx report downloaded from Groww." };
  if (report.size > maxGrowwReportBytes) return { ok: false, message: "This report is larger than the 2 MB preview limit." };
  try {
    const user = await requireUser();
    const inspection = await inspectGrowwWorkbook(client, new Uint8Array(await report.arrayBuffer()), report.name, user.id);
    return { ok: true, inspection };
  } catch (error) {
    if (error instanceof GrowwImportError) return { ok: false, message: error.message };
    console.error("Unable to preview Groww report", error);
    return { ok: false, message: "TradeLens could not inspect this workbook. No positions were imported." };
  }
}

export type ImportGrowwReportResult =
  | { ok: true; summary: GrowwImportSummary; positions: PositionRecord[]; history: GrowwImportHistoryRecord[] }
  | { ok: false; message: string };

function parseDirectionChoices(value: FormDataEntryValue | null): GrowwDirectionChoices {
  if (typeof value !== "string" || value.length > 20_000) throw new Error("The direction selections are invalid.");
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The direction selections are invalid.");
  const choices: GrowwDirectionChoices = {};
  for (const [row, direction] of Object.entries(parsed)) {
    if (!/^\d+$/.test(row) || (direction !== "long" && direction !== "short")) throw new Error("The direction selections are invalid.");
    choices[row] = direction;
  }
  return choices;
}

export async function importGrowwReport(formData: FormData): Promise<ImportGrowwReportResult> {
  const report = formData.get("report");
  if (!(report instanceof File) || report.size === 0) return { ok: false, message: "Choose the Groww report again before importing." };
  if (!report.name.toLowerCase().endsWith(".xlsx")) return { ok: false, message: "Upload the original .xlsx report downloaded from Groww." };
  if (report.size > maxGrowwReportBytes) return { ok: false, message: "This report is larger than the 2 MB import limit." };
  try {
    const user = await requireUser();
    const choices = parseDirectionChoices(formData.get("directions"));
    const summary = await importGrowwWorkbook(client, new Uint8Array(await report.arrayBuffer()), report.name, choices, user.id);
    const [positions, history] = await Promise.all([listPositions(client, "actual", user.id), listGrowwImportHistory(client, user.id)]);
    revalidatePath("/");
    return { ok: true, summary, positions, history };
  } catch (error) {
    if (error instanceof GrowwImportError) return { ok: false, message: error.message };
    console.error("Unable to import Groww report", error);
    return { ok: false, message: error instanceof Error ? error.message : "TradeLens could not import this workbook. Nothing was changed." };
  }
}

// Retained for the inactive Checkpoint 2 component while the connected page uses positions.
export async function saveCompletedTrade(input: CompletedTradeInput): Promise<
  { ok: true; trade: CompletedTradeRecord } | { ok: false; message: string; fieldErrors: Record<string, string> }
> {
  try {
    const trade = await createCompletedTrade(client, input);
    revalidatePath("/");
    return { ok: true, trade };
  } catch (error) {
    if (error instanceof TradeValidationError) return { ok: false, message: error.message, fieldErrors: error.fieldErrors };
    return { ok: false, message: "TradeLens could not save this trade.", fieldErrors: {} };
  }
}
