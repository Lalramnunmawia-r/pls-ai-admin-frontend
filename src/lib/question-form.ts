/**
 * Admin "Upload question" form logic, kept pure so it can be unit-tested.
 * Mirrors V2QuestionCreate in the microservice (app/schemas/admin_v2.py); the backend stays the
 * source of truth and its `detail` messages are what the UI shows on a rejected upload.
 */

export const OPTION_LABELS = ["A", "B", "C", "D"] as const;
export type OptionLabel = (typeof OPTION_LABELS)[number];
export type QuestionDifficulty = "easy" | "medium" | "hard";
export type QuestionSourceInput = "textbook_exercise" | "previous_year";

export type QuestionCreateInput = {
  question_text: string;
  options: [string, string, string, string];
  correct_option: OptionLabel;
  explanation?: string | null;
  difficulty: QuestionDifficulty;
  marks: number;
  source: QuestionSourceInput;
  year_tag?: string | null;
  concept_tag?: string | null;
  /** Omit to let the server pick the least-filled practice pool. */
  pool_group?: number | null;
};

export type QuestionDraft = {
  questionText: string;
  options: [string, string, string, string];
  correct: OptionLabel | "";
  explanation: string;
  difficulty: QuestionDifficulty;
  marks: string;
  source: QuestionSourceInput;
  year: string;
  concept: string;
  /** "" = automatic. */
  pool: string;
};

export const EMPTY_QUESTION_DRAFT: QuestionDraft = {
  questionText: "",
  options: ["", "", "", ""],
  correct: "",
  explanation: "",
  difficulty: "medium",
  marks: "1",
  source: "textbook_exercise",
  year: "",
  concept: "",
  pool: ""
};

/** Limits the student quiz applies when picking questions (app/api/quiz.py `_is_low_quality_question`). */
export const QUIZ_MAX_QUESTION_CHARS = 240;

export type QuestionErrors = Partial<Record<"questionText" | "options" | "correct" | "marks" | "year" | "pool", string>>;

export function validateQuestionDraft(draft: QuestionDraft): QuestionErrors {
  const errors: QuestionErrors = {};
  const text = draft.questionText.trim();
  if (!text) errors.questionText = "Question text is required.";
  else if (text.length > 4000) errors.questionText = "Question text must be 4000 characters or fewer.";

  const options = draft.options.map((o) => o.trim());
  if (options.some((o) => !o)) errors.options = "Fill in all four options.";
  else if (new Set(options.map((o) => o.toLowerCase())).size !== options.length)
    errors.options = "Options must be different from each other.";
  else if (options.some((o) => o.length > 500)) errors.options = "Each option must be 500 characters or fewer.";

  if (!draft.correct) errors.correct = "Choose the correct option.";

  const marks = Number(draft.marks);
  if (!Number.isInteger(marks) || marks < 1 || marks > 20) errors.marks = "Marks must be a whole number from 1 to 20.";

  if (draft.source === "previous_year") {
    const year = draft.year.trim();
    if (!year) errors.year = "Year is required for a previous-year question.";
    else if (!/^(19|20)\d{2}$/.test(year)) errors.year = "Enter a four-digit year, e.g. 2024.";
  }

  if (draft.pool && !["1", "2", "3", "4"].includes(draft.pool)) errors.pool = "Pool must be 1–4.";
  return errors;
}

/**
 * Reasons the student practice quiz would skip or garble this question. Not blocking: the
 * question is still saved, but the admin should know it may never reach students as written.
 */
export function quizWarnings(draft: QuestionDraft): string[] {
  const warnings: string[] = [];
  const text = draft.questionText.trim();
  if (text.length > QUIZ_MAX_QUESTION_CHARS)
    warnings.push(
      `The question is ${text.length} characters. The student quiz skips questions over ${QUIZ_MAX_QUESTION_CHARS} characters.`
    );
  if ((text.match(/\b\d+\.\d+\b/g) ?? []).length >= 2)
    warnings.push("The question contains two or more numbers like “1.2”. The student quiz skips these.");
  const options = draft.options.map((o) => o.trim().toLowerCase());
  if (options.some((o) => o === "true" || o === "false"))
    warnings.push("An option is “True” or “False”. The student quiz skips True/False-style questions.");
  if (draft.options.some((o) => /\b(all|none|both)\s+of\s+the\s+above\b|\b(both\s+)?[A-D]\s+(and|&)\s+[A-D]\b/i.test(o)))
    warnings.push("Students see the options in a shuffled order, so options like “All of the above” or “A and B” may not make sense.");
  return warnings;
}

const blankToNull = (value: string): string | null => value.trim() || null;

/** Build the API payload from a draft that passed validation. */
export function toQuestionPayload(draft: QuestionDraft): QuestionCreateInput {
  return {
    question_text: draft.questionText.trim(),
    options: draft.options.map((o) => o.trim()) as QuestionCreateInput["options"],
    correct_option: draft.correct as OptionLabel,
    explanation: blankToNull(draft.explanation),
    difficulty: draft.difficulty,
    marks: Number(draft.marks),
    source: draft.source,
    year_tag: draft.source === "previous_year" ? draft.year.trim() : null,
    concept_tag: blankToNull(draft.concept),
    pool_group: draft.pool ? Number(draft.pool) : null
  };
}

export type DisplayOption = { text: string; correct: boolean };

/**
 * Normalise a stored `options` value for display. Quiz rows store `[{label, text, is_correct}]`;
 * older rows may hold plain strings or a `{A: "...", B: "..."}` map.
 */
export function optionList(options: unknown): DisplayOption[] {
  if (Array.isArray(options))
    return options.map((o, i) => {
      if (typeof o === "string") return { text: o, correct: false };
      if (o && typeof o === "object") {
        const rec = o as Record<string, unknown>;
        const label = String(rec.label ?? OPTION_LABELS[i] ?? "").trim();
        const text = String(rec.text ?? rec.value ?? "").trim();
        return { text: label ? `${label}. ${text}` : text, correct: rec.is_correct === true };
      }
      return { text: String(o), correct: false };
    });
  if (options && typeof options === "object")
    return Object.entries(options).map(([k, v]) => ({ text: `${k}. ${String(v)}`, correct: false }));
  return [];
}

// ── Question image (mirrors app/utils/question_image.py; the server re-checks the real bytes) ──

export const QUESTION_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
export const QUESTION_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = new Set(QUESTION_IMAGE_ACCEPT.split(","));
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

/** Quick client-side check so obvious mistakes fail before upload. Returns an error or null. */
export function validateQuestionImage(file: { name: string; type: string; size: number }): string | null {
  if (file.size === 0) return "The image file is empty.";
  if (file.size > QUESTION_IMAGE_MAX_BYTES) return "The image is larger than 5 MB.";
  // Some browsers leave `type` blank, so fall back to the extension.
  if (!(IMAGE_TYPES.has(file.type) || (!file.type && IMAGE_EXT.test(file.name)))) return "Use a PNG, JPEG, WebP or GIF image.";
  return null;
}
