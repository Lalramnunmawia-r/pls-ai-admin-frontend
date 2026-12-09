"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CircleCheck, HelpCircle, Plus, Power, Trash2 } from "lucide-react";
import { contentApi, qk, type QuizQuestion } from "@/lib/api/admin-v2";
import { useFeedback } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, Notice, SkeletonList } from "@/components/ui/layout";
import { optionList } from "@/lib/question-form";
import { QuestionUploadForm } from "./question-upload-form";
import { QuestionImage, QuestionImageActions } from "./question-image";

const SOURCE_LABEL: Record<string, string> = {
  ai_generated: "AI generated",
  textbook_exercise: "textbook",
  previous_year: "PYQ"
};

/** Quiz questions for one subtopic: AI-generated ones plus questions admins upload. */
export function QuestionsTab({ subtopicId }: { subtopicId: string }) {
  const queryClient = useQueryClient();
  const feedback = useFeedback();
  const [uploading, setUploading] = useState(false);
  const questions = useQuery({ queryKey: qk.subtopicQuestions(subtopicId), queryFn: () => contentApi.subtopicQuestions(subtopicId) });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.subtopicQuestions(subtopicId) }),
      queryClient.invalidateQueries({ queryKey: qk.subtopicSummary(subtopicId) })
    ]);

  const toggle = useMutation({
    mutationFn: (q: QuizQuestion) => contentApi.updateQuestion(q.id, { is_active: !q.is_active }),
    onSuccess: refresh,
    onError: (err) => feedback.error(err, "Update failed")
  });
  const remove = useMutation({
    mutationFn: contentApi.deleteQuestion,
    onSuccess: async () => {
      feedback.success("Question deleted.");
      await refresh();
    },
    onError: (err) => feedback.error(err, "Delete failed")
  });

  const rows = questions.data ?? [];

  return (
    <div className="space-y-4">
      {uploading ? (
        <QuestionUploadForm subtopicId={subtopicId} onCreated={refresh} onCancel={() => setUploading(false)} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-muted">{questions.data ? `${rows.length} question${rows.length === 1 ? "" : "s"}` : ""}</p>
          <Button variant="accent" icon={<Plus size={16} />} onClick={() => setUploading(true)}>
            Upload question
          </Button>
        </div>
      )}

      {questions.isLoading && <SkeletonList rows={3} className="h-28" />}
      {questions.error && <Notice tone="danger">Failed to load questions.</Notice>}
      {questions.data && rows.length === 0 && (
        <EmptyState
          icon={<HelpCircle size={22} />}
          title="No quiz questions"
          message="Upload your own, or they are generated from the content after a textbook is approved."
        />
      )}

      <ol className="space-y-3">
        {rows.map((q, index) => {
          const options = optionList(q.options);
          return (
            <li key={q.id}>
              <Card className={q.is_active ? "" : "opacity-60"}>
                <div className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold tabular-nums text-ink-muted">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-2 text-sm">
                    <p className="whitespace-pre-wrap font-medium text-ink">{q.question_text}</p>
                    {q.image_url && <QuestionImage src={q.image_url} />}
                    {options.length > 0 && (
                      <ul className="space-y-1 text-ink-muted">
                        {options.map((o) => (
                          <li
                            key={o.text}
                            className={`rounded-control px-2.5 py-1.5 ${o.correct ? "bg-success-soft font-medium text-success" : "bg-surface-muted"}`}
                          >
                            {o.text}
                          </li>
                        ))}
                      </ul>
                    )}
                    {q.correct_answer && (
                      <p className="flex items-start gap-1.5 text-success">
                        <CircleCheck size={15} className="mt-0.5 shrink-0" />
                        <span>{q.correct_answer}</span>
                      </p>
                    )}
                    {q.explanation && <p className="whitespace-pre-wrap text-xs text-ink-muted">{q.explanation}</p>}
                    <div className="flex flex-wrap gap-1.5">
                      <Badge>{q.question_type.replace("_", " ")}</Badge>
                      <Badge>{q.difficulty}</Badge>
                      <Badge>
                        {q.marks} mark{q.marks === 1 ? "" : "s"}
                      </Badge>
                      <Badge tone={q.source === "ai_generated" ? "neutral" : "info"}>
                        {SOURCE_LABEL[q.source] ?? q.source}
                        {q.year_tag ? ` ${q.year_tag}` : ""}
                      </Badge>
                      <Badge>pool {q.pool_group}</Badge>
                      {!q.is_active && <Badge tone="warning">disabled</Badge>}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1.5">
                    <QuestionImageActions question={q} onChanged={refresh} />
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Power size={14} />}
                      disabled={toggle.isPending}
                      onClick={() => toggle.mutate(q)}
                    >
                      {q.is_active ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      size="sm"
                      variant="soft-danger"
                      icon={<Trash2 size={14} />}
                      onClick={async () => {
                        if (await feedback.confirm("Delete this question?", { confirmLabel: "Delete", danger: true })) remove.mutate(q.id);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
