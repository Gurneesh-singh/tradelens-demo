import type { PositionRecord } from "./trades/position";
import type { JournalConversationSnapshot } from "./journal-conversation";
import type { JournalSessionRecord, JournalStage } from "./journal";

export const JOURNAL_AGENT_CONTEXT_VERSION = "journal-agent-context-v2";

export type JournalAgentContext = {
  schemaVersion: typeof JOURNAL_AGENT_CONTEXT_VERSION;
  stage: JournalStage;
  instrument: {
    kind: PositionRecord["instrument"];
    symbol: string;
    displayName: string | null;
    exchange: string;
    underlying: string | null;
    expiry: string | null;
    strikePaise: number | null;
    optionType: PositionRecord["optionType"];
    lotSize: number | null;
  };
  position: {
    account: PositionRecord["account"];
    status: PositionRecord["status"];
    direction: PositionRecord["direction"];
    quantity: number;
    source: PositionRecord["source"];
    positionUpdatedAtUtc: string;
  };
  entryExecution: {
    pricePaise: number;
    executedAtUtc: string;
    timePrecision: PositionRecord["entryTimePrecision"];
  };
  exitExecution: {
    pricePaise: number | null;
    executedAtUtc: string | null;
    timePrecision: PositionRecord["exitTimePrecision"];
  } | null;
  financialOutcome: {
    chargesPaise: number | null;
    grossPnlPaise: number | null;
    netPnlPaise: number | null;
    brokerReportedPnlPaise: number | null;
  } | null;
  confirmedEntryPlan: {
    questionVersion: string;
    answers: JournalSessionRecord["answers"];
  } | null;
  currentJournalEvidence: Array<{
    questionKey: JournalConversationSnapshot["slots"][number]["questionKey"];
    state: JournalConversationSnapshot["slots"][number]["state"];
    value: string | null;
    clarifications: string[];
  }>;
  dataQuality: {
    unknownFields: string[];
    intentionallyExcluded: string[];
  };
};

export function buildJournalAgentContext(input: {
  position: PositionRecord;
  stage: JournalStage;
  conversation: JournalConversationSnapshot;
  confirmedEntrySession?: JournalSessionRecord | null;
}): JournalAgentContext {
  const { position, stage, conversation } = input;
  if (conversation.stage !== stage) throw new Error("The conversation stage does not match the requested context.");

  const includeOutcome = stage === "exit";
  const unknownFields: string[] = [];
  if (position.instrument === "option" && position.lotSize === null) unknownFields.push("instrument.lotSize");
  if (includeOutcome && position.exitPricePaise === null) unknownFields.push("exitExecution.pricePaise");
  if (includeOutcome && position.closedAtUtc === null) unknownFields.push("exitExecution.executedAtUtc");
  if (includeOutcome && position.chargesPaise === null) unknownFields.push("financialOutcome.chargesPaise");
  if (includeOutcome && position.grossPaise === null) unknownFields.push("financialOutcome.grossPnlPaise");
  if (includeOutcome && position.netPaise === null) unknownFields.push("financialOutcome.netPnlPaise");
  if (includeOutcome && position.reportedPnlPaise === null) unknownFields.push("financialOutcome.brokerReportedPnlPaise");

  const confirmedEntrySession = stage === "exit"
    && input.confirmedEntrySession?.positionId === position.id
    && input.confirmedEntrySession.stage === "entry"
    && input.confirmedEntrySession.status === "confirmed"
    ? input.confirmedEntrySession
    : null;

  return {
    schemaVersion: JOURNAL_AGENT_CONTEXT_VERSION,
    stage,
    instrument: {
      kind: position.instrument,
      symbol: position.symbol,
      displayName: position.displayName,
      exchange: position.exchange,
      underlying: position.underlying,
      expiry: position.expiry,
      strikePaise: position.strikePaise,
      optionType: position.optionType,
      lotSize: position.lotSize,
    },
    position: {
      account: position.account,
      status: position.status,
      direction: position.direction,
      quantity: position.quantity,
      source: position.source,
      positionUpdatedAtUtc: position.updatedAtUtc,
    },
    entryExecution: {
      pricePaise: position.entryPricePaise,
      executedAtUtc: position.openedAtUtc,
      timePrecision: position.entryTimePrecision,
    },
    exitExecution: includeOutcome ? {
      pricePaise: position.exitPricePaise,
      executedAtUtc: position.closedAtUtc,
      timePrecision: position.exitTimePrecision,
    } : null,
    financialOutcome: includeOutcome ? {
      chargesPaise: position.chargesPaise,
      grossPnlPaise: position.grossPaise,
      netPnlPaise: position.netPaise,
      brokerReportedPnlPaise: position.reportedPnlPaise,
    } : null,
    confirmedEntryPlan: confirmedEntrySession ? {
      questionVersion: confirmedEntrySession.questionVersion,
      answers: confirmedEntrySession.answers,
    } : null,
    currentJournalEvidence: conversation.slots.map((slot) => ({
      questionKey: slot.questionKey,
      state: slot.state,
      value: slot.value,
      clarifications: slot.clarifications,
    })),
    dataQuality: {
      unknownFields,
      intentionallyExcluded: [
        ...(stage === "entry" ? ["exitExecution", "financialOutcome"] : []),
        "liveMarketPrice",
        "marketNews",
        "inferredStopLoss",
        "otherPositions",
        "brokerSourceFileDetails",
      ],
    },
  };
}
