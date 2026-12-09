"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CircleCheck, Upload, X } from "lucide-react";
import { contentApi, type QuizQuestion } from "@/lib/api/admin-v2";
import {
  EMPTY_QUESTION_DRAFT,
  OPTION_LABELS,
  quizWarnings,
  toQuestionPayload,
  validateQuestionDraft,
  type QuestionDraft,
  type QuestionErrors
} from "@/lib/question-form";
import { useFeedback } from "@/components/ui/feedback";
import { SelectField, TextAreaField, TextField, inputClass } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/layout";
import { ImagePickerField } from "./question-image";

const DIFFICULTIES = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" }
];
const SOURCES = [
  { value: "textbook_exercise", label: "Textbook / own question" },
  { value: "previous_year", label: "Previous-year question (PYQ)" }
];
const POOLS = [{ value: "", label: "Automatic (balance pools)" }, ...["1", "2", "3", "4"].map((p) => ({ value: p, label: `Pool ${p}` }))];

/** Form for uploading one admin-written MCQ to a subtopic's practice quiz. */
export function QuestionUploadForm({
  subtopicId,
  onCreated,
  onCancel
}: {
  subtopicId: string;
  onCreated: (question: QuizQuestion) => Promise<unknown> | void;
  onCancel: () => void;
}) {
  const feedback = useFeedback();
  const [draft, setDraft] = useState<QuestionDraft>(EMPTY_QUESTION_DRAFT);
  const [errors, setErrors] = useState<QuestionErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const warnings = quizWarnings(draft);

  const update = (patch: Partial<QuestionDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    // Re-validate live only after the first submit attempt, so empty fields don't shout early.
    if (submitted) setErrors(validateQuestionDraft(next));
  };
  const setOption = (index: number, value: string) => {
    const options = [...draft.options] as QuestionDraft["options"];
    options[index] = value;
    update({ options });
  };

  const create = useMutation({
    mutationFn: () => contentApi.createQuestion(subtopicId, toQuestionPayload(draft), image),
    onSuccess: async (question) => {
      feedback.success(`Question uploaded to pool ${question.pool_group}.`);
      setImage(null);
      setDraft({ ...EMPTY_QUESTION_DRAFT, difficulty: draft.difficulty, source: draft.source, year: draft.year, marks: draft.marks });
      setErrors({});
      setSubmitted(false);
      await onCreated(question);
    },
    onError: (err) => feedback.error(err, "Upload failed")
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const problems = validateQuestionDraft(draft);
    setErrors(problems);
    if (Object.keys(problems).length === 0) create.mutate();
  };

  return (
    <Card padding="p-5">
      <form className="space-y-4" onSubmit={submit} noValidate>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-ink">Upload a question</p>
            <p className="text-xs text-ink-muted">
              Multiple choice with four options. It joins this subtopic&apos;s practice quiz straight away.
            </p>
          </div>
          <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={onCancel}>
            Close
          </Button>
        </div>

        <TextAreaField
          label="Question"
          rows={3}
          value={draft.questionText}
          onChange={(e) => update({ questionText: e.target.value })}
          error={errors.questionText}
          hint={`${draft.questionText.trim().length} characters`}
          placeholder="e.g. Which organelle is known as the powerhouse of the cell?"
          autoFocus
        />

        <ImagePickerField file={image} onChange={setImage} />

        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium text-ink">Options — select the correct one</legend>
          {OPTION_LABELS.map((label, index) => {
            const isCorrect = draft.correct === label;
            return (
              <div key={label} className="flex items-center gap-2">
                <label
                  className={`flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-control border px-3 text-sm font-semibold transition-colors ${
                    isCorrect ? "border-success bg-success-soft text-success" : "border-line-strong text-ink-muted hover:bg-surface-muted"
                  }`}
                  title="Mark as correct"
                >
                  <input
                    type="radio"
                    name="correct-option"
                    value={label}
                    checked={isCorrect}
                    onChange={() => update({ correct: label })}
                    className="accent-current"
                  />
                  {label}
                </label>
                <input
                  aria-label={`Option ${label}`}
                  value={draft.options[index]}
                  onChange={(e) => setOption(index, e.target.value)}
                  placeholder={`Option ${label}`}
                  className={`${inputClass} min-w-0 flex-1`}
                />
                {isCorrect && <CircleCheck size={18} className="shrink-0 text-success" aria-label="Correct answer" />}
              </div>
            );
          })}
          {(errors.options || errors.correct) && <p className="text-xs font-medium text-danger">{errors.options ?? errors.correct}</p>}
        </fieldset>

        <TextAreaField
          label="Explanation (optional)"
          rows={2}
          value={draft.explanation}
          onChange={(e) => update({ explanation: e.target.value })}
          hint="Shown to the student after they answer."
        />

        <div className="grid gap-4 md:grid-cols-3">
          <SelectField
            label="Source"
            value={draft.source}
            onChange={(e) => update({ source: e.target.value as QuestionDraft["source"] })}
            options={SOURCES}
          />
          {draft.source === "previous_year" && (
            <TextField
              label="Exam year"
              inputMode="numeric"
              maxLength={4}
              value={draft.year}
              onChange={(e) => update({ year: e.target.value })}
              error={errors.year}
              placeholder="e.g. 2024"
            />
          )}
          <SelectField
            label="Difficulty"
            value={draft.difficulty}
            onChange={(e) => update({ difficulty: e.target.value as QuestionDraft["difficulty"] })}
            options={DIFFICULTIES}
          />
          <TextField
            label="Marks"
            type="number"
            min={1}
            max={20}
            value={draft.marks}
            onChange={(e) => update({ marks: e.target.value })}
            error={errors.marks}
          />
          <TextField
            label="Concept (optional)"
            value={draft.concept}
            onChange={(e) => update({ concept: e.target.value })}
            hint="Defaults to the subtopic name."
            placeholder="e.g. Cellular respiration"
          />
          <SelectField
            label="Practice pool"
            value={draft.pool}
            onChange={(e) => update({ pool: e.target.value })}
            options={POOLS}
            error={errors.pool}
            hint="Students rotate through pools 1–4 on each attempt."
          />
        </div>

        {warnings.length > 0 && (
          <Notice tone="warning">
            <ul className="list-disc space-y-1 pl-4">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Notice>
        )}

        <div className="flex gap-2">
          <Button type="submit" variant="accent" icon={<Upload size={16} />} loading={create.isPending}>
            Upload question
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}
