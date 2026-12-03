import { describe, expect, it } from "vitest";
import { ENTRY_JOURNAL_QUESTIONS, JournalValidationError, validateJournalSessionInput } from "./journal";

describe("journal interview validation", () => {
  it("normalises answered and skipped responses", () => {
    const result = validateJournalSessionInput({
      positionId: "position-one",
      stage: "entry",
      status: "draft",
      currentStep: 2,
      answers: [
        { questionKey: "entry_reason_trigger", responseStatus: "answered", answerText: "  Breakout with volume  " },
        { questionKey: "time_horizon", responseStatus: "skipped", answerText: "ignored" },
      ],
    });
    expect(result.answers).toEqual([
      { questionKey: "entry_reason_trigger", responseStatus: "answered", answerText: "Breakout with volume" },
      { questionKey: "time_horizon", responseStatus: "skipped", answerText: null },
    ]);
  });

  it("requires an explicit response for every question before confirmation", () => {
    expect(() => validateJournalSessionInput({
      positionId: "position-one",
      stage: "entry",
      status: "confirmed",
      currentStep: ENTRY_JOURNAL_QUESTIONS.length,
      answers: [{ questionKey: "entry_reason_trigger", responseStatus: "answered", answerText: "Breakout" }],
    })).toThrow(JournalValidationError);
  });

  it("rejects question keys from the other interview stage", () => {
    expect(() => validateJournalSessionInput({
      positionId: "position-one",
      stage: "entry",
      status: "draft",
      currentStep: 0,
      answers: [{ questionKey: "outcome", responseStatus: "answered", answerText: "Moved higher" }],
    })).toThrow(/invalid or repeated/i);
  });
});
