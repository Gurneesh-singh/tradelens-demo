import { describe, expect, it } from "vitest";
import {
  buildJournalPromptSsml,
  buildSpeechSynthesisUrl,
  validateSynthesisPrompt,
} from "./voice-synthesis";

describe("voice synthesis contract", () => {
  it("builds the regional Azure synthesis endpoint", () => {
    expect(buildSpeechSynthesisUrl("centralindia"))
      .toBe("https://centralindia.tts.speech.microsoft.com/cognitiveservices/v1");
  });

  it("builds escaped English India SSML", () => {
    const ssml = buildJournalPromptSsml("What changed & how did you respond?");
    expect(ssml).toContain('xml:lang="en-IN"');
    expect(ssml).toContain('name="en-IN-NeerjaNeural"');
    expect(ssml).toContain("What changed &amp; how did you respond?");
  });

  it("rejects Indic-script prompts and unsupported voices", () => {
    expect(() => validateSynthesisPrompt("आपने क्या किया?"))
      .toThrow(/English using Latin script/);
    expect(() => buildJournalPromptSsml("What happened?", "hi-IN-SwaraNeural"))
      .toThrow(/English \(India\)/);
  });
});
