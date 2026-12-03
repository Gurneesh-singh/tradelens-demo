import { describe, expect, it } from "vitest";
import {
  JOURNAL_CONVERSATION_MAX_CLARIFICATIONS,
  appendJournalClarification,
  createEmptyJournalConversation,
  journalConversationReadyForReview,
  nextUnresolvedJournalSlot,
} from "./journal-conversation";

describe("journal conversation clarification policy", () => {
  it("adds a clarification only to the first unresolved required slot", () => {
    const conversation = createEmptyJournalConversation("entry");
    const wrongTarget = appendJournalClarification(conversation, "time_horizon", "How long do you expect to hold it?");
    expect(wrongTarget.appended).toBe(false);

    const result = appendJournalClarification(conversation, "entry_reason_trigger", "What specific signal triggered the entry?");
    expect(result.appended).toBe(true);
    expect(nextUnresolvedJournalSlot(result.conversation)?.clarifications).toEqual(["What specific signal triggered the entry?"]);
  });

  it("does not repeat a clarification and enforces the hard limit", () => {
    let conversation = createEmptyJournalConversation("entry");
    const first = appendJournalClarification(conversation, "entry_reason_trigger", "Clarification 1?");
    expect(first.appended).toBe(true);
    conversation = first.conversation;

    const earlyRepeat = appendJournalClarification(conversation, "entry_reason_trigger", "  clarification   1? ");
    expect(earlyRepeat.appended).toBe(false);
    expect(earlyRepeat.limitReached).toBe(false);

    for (let index = 2; index <= JOURNAL_CONVERSATION_MAX_CLARIFICATIONS; index += 1) {
      const result = appendJournalClarification(conversation, "entry_reason_trigger", `Clarification ${index}?`);
      expect(result.appended).toBe(true);
      conversation = result.conversation;
    }

    const repeated = appendJournalClarification(conversation, "entry_reason_trigger", "Clarification 3?");
    expect(repeated.appended).toBe(false);
    expect(repeated.limitReached).toBe(true);

    const extra = appendJournalClarification(conversation, "entry_reason_trigger", "A fourth question?");
    expect(extra.appended).toBe(false);
    expect(extra.limitReached).toBe(true);
  });

  it("allows review when required fields resolve while optional context remains empty", () => {
    const conversation = createEmptyJournalConversation("entry");
    const resolved = {
      ...conversation,
      slots: conversation.slots.map((slot) => slot.questionKey === "market_context"
        ? slot
        : { ...slot, state: "complete" as const, value: `Confirmed ${slot.questionKey}` }),
    };
    expect(journalConversationReadyForReview(resolved)).toBe(true);
  });
});
