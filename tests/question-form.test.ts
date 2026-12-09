import { describe, expect, it } from "vitest";
import {
  EMPTY_QUESTION_DRAFT,
  optionList,
  QUESTION_IMAGE_MAX_BYTES,
  validateQuestionImage,
  quizWarnings,
  toQuestionPayload,
  validateQuestionDraft,
  type QuestionDraft
} from "../src/lib/question-form";

const valid = (patch: Partial<QuestionDraft> = {}): QuestionDraft => ({
  ...EMPTY_QUESTION_DRAFT,
  questionText: "  Which organelle makes ATP? ",
  options: ["Nucleus", " Mitochondrion ", "Ribosome", "Golgi body"],
  correct: "B",
  ...patch
});

describe("validateQuestionDraft", () => {
  it("accepts a complete draft", () => {
    expect(validateQuestionDraft(valid())).toEqual({});
  });

  it("flags every missing piece of an empty draft", () => {
    const errors = validateQuestionDraft(EMPTY_QUESTION_DRAFT);
    expect(Object.keys(errors).sort()).toEqual(["correct", "options", "questionText"]);
  });

  it("rejects duplicate options case-insensitively", () => {
    expect(validateQuestionDraft(valid({ options: ["Yes", "yes ", "No", "Maybe"] })).options).toMatch(/different/);
  });

  it("checks marks range and whole numbers", () => {
    expect(validateQuestionDraft(valid({ marks: "0" })).marks).toBeDefined();
    expect(validateQuestionDraft(valid({ marks: "1.5" })).marks).toBeDefined();
    expect(validateQuestionDraft(valid({ marks: "21" })).marks).toBeDefined();
    expect(validateQuestionDraft(valid({ marks: "20" })).marks).toBeUndefined();
  });

  it("requires a four-digit year only for previous-year questions", () => {
    expect(validateQuestionDraft(valid({ source: "previous_year" })).year).toMatch(/required/);
    expect(validateQuestionDraft(valid({ source: "previous_year", year: "24" })).year).toMatch(/four-digit/);
    expect(validateQuestionDraft(valid({ source: "previous_year", year: "2024" })).year).toBeUndefined();
    expect(validateQuestionDraft(valid({ year: "abc" })).year).toBeUndefined();
  });
});

describe("toQuestionPayload", () => {
  it("trims, nulls blanks and leaves the pool to the server by default", () => {
    expect(toQuestionPayload(valid({ explanation: "  ", year: "2020" }))).toEqual({
      question_text: "Which organelle makes ATP?",
      options: ["Nucleus", "Mitochondrion", "Ribosome", "Golgi body"],
      correct_option: "B",
      explanation: null,
      difficulty: "medium",
      marks: 1,
      source: "textbook_exercise",
      year_tag: null,
      concept_tag: null,
      pool_group: null
    });
  });

  it("sends year and pool when set", () => {
    const payload = toQuestionPayload(valid({ source: "previous_year", year: " 2023 ", pool: "3", marks: "2" }));
    expect(payload).toMatchObject({ source: "previous_year", year_tag: "2023", pool_group: 3, marks: 2 });
  });
});

describe("quizWarnings", () => {
  it("is quiet for a normal question", () => {
    expect(quizWarnings(valid())).toEqual([]);
  });

  it("warns about things the student quiz skips or garbles", () => {
    expect(quizWarnings(valid({ questionText: "x".repeat(241) }))[0]).toMatch(/241 characters/);
    expect(quizWarnings(valid({ questionText: "Compare 1.5 and 2.25" }))[0]).toMatch(/skips/);
    expect(quizWarnings(valid({ options: ["True", "False", "Maybe", "Unknown"] }))[0]).toMatch(/True\/False/);
    expect(quizWarnings(valid({ options: ["a", "b", "Both A and B", "c"] }))[0]).toMatch(/shuffled/);
    expect(quizWarnings(valid({ options: ["a", "b", "None of the above", "c"] }))[0]).toMatch(/shuffled/);
  });
});

describe("optionList", () => {
  it("renders stored quiz options with the correct one flagged", () => {
    expect(
      optionList([
        { label: "A", text: "Nucleus", is_correct: false },
        { label: "B", text: "Mitochondrion", is_correct: true }
      ])
    ).toEqual([
      { text: "A. Nucleus", correct: false },
      { text: "B. Mitochondrion", correct: true }
    ]);
  });

  it("handles plain strings, letter maps and junk", () => {
    expect(optionList(["x"])).toEqual([{ text: "x", correct: false }]);
    expect(optionList({ A: "x" })).toEqual([{ text: "A. x", correct: false }]);
    expect(optionList(null)).toEqual([]);
  });
});

describe("validateQuestionImage", () => {
  const file = (name: string, type: string, size = 1000) => ({ name, type, size });

  it("accepts supported image types", () => {
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif"]) expect(validateQuestionImage(file("x", type))).toBeNull();
  });

  it("falls back to the extension when the browser gives no type", () => {
    expect(validateQuestionImage(file("diagram.JPG", ""))).toBeNull();
    expect(validateQuestionImage(file("diagram.bmp", ""))).toMatch(/PNG, JPEG/);
  });

  it("rejects other types, empty and oversized files", () => {
    expect(validateQuestionImage(file("x.svg", "image/svg+xml"))).toMatch(/PNG, JPEG/);
    expect(validateQuestionImage(file("x.pdf", "application/pdf"))).toMatch(/PNG, JPEG/);
    expect(validateQuestionImage(file("x.png", "image/png", 0))).toMatch(/empty/);
    expect(validateQuestionImage(file("x.png", "image/png", QUESTION_IMAGE_MAX_BYTES + 1))).toMatch(/5 MB/);
    expect(validateQuestionImage(file("x.png", "image/png", QUESTION_IMAGE_MAX_BYTES))).toBeNull();
  });
});
