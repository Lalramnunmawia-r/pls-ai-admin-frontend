"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileCheck2,
  FileQuestion,
  Loader2,
  RotateCw,
  ShieldCheck,
  Trash2,
  Upload
} from "lucide-react";
import {
  boardPaperKeys,
  boardPapersApi,
  type BoardPaper,
  type BoardPaperQuestion,
  type MatchStatus
} from "@/lib/api/board-papers";
import type { V2Subject } from "@/lib/api/admin-v2";
import { useFeedback } from "@/components/ui/feedback";
import { FileField, SelectField, TextField } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Notice, SkeletonList } from "@/components/ui/layout";
import { StatusChip, type Tone } from "@/components/ui/badge";
import { Tabs } from "@/components/ui/tabs";
import { PYQ_MAX_BYTES, PYQ_MAX_MB } from "@/lib/pyq";

const OTHER_SUBJECT = "__other__";

const STATUS: Record<BoardPaper["status"], { label: string; tone: Tone }> = {
  processing: { label: "Checking", tone: "info" },
  published: { label: "Published", tone: "success" },
  hidden: { label: "Hidden", tone: "neutral" },
  mismatch: { label: "Doesn't match", tone: "danger" },
  failed: { label: "Failed", tone: "danger" }
};

const MATCH: Record<MatchStatus, { label: string; tone: Tone }> = {
  matched: { label: "Matched", tone: "success" },
  mismatch: { label: "Wrong answer attached", tone: "danger" },
  missing_answer: { label: "No answer found", tone: "warning" },
  unsure: { label: "Not confirmed", tone: "warning" }
};

function pdfProblem(file: File | null, what: string): string | null {
  if (!file) return `Choose the ${what}.`;
  if (!file.name.toLowerCase().endsWith(".pdf")) return `The ${what} must be a PDF (in Word: File → Save as → PDF).`;
  if (file.size > PYQ_MAX_BYTES) return `The ${what} is larger than ${PYQ_MAX_MB} MB.`;
  return null;
}

/**
 * Question papers for a class. A question paper is always uploaded together with its answer paper.
 * The AI reads both, pairs every question with its answer and has a second model check each pair;
 * only questions whose answer matches are published to students.
 */
export function ClassBoardPapers({ classId, subjects }: { classId: string; subjects: V2Subject[] }) {
  const queryClient = useQueryClient();
  const feedback = useFeedback();
  const [subjectChoice, setSubjectChoice] = useState(subjects[0]?.id ?? OTHER_SUBJECT);
  const [otherSubject, setOtherSubject] = useState("");
  const [title, setTitle] = useState("");
  const [questionFile, setQuestionFile] = useState<File | null>(null);
  const [answerFile, setAnswerFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  const subjectName =
    subjectChoice === OTHER_SUBJECT ? otherSubject.trim() : subjects.find((s) => s.id === subjectChoice)?.name ?? "";
  const suggestedTitle = subjectName || "Question paper";

  const papers = useQuery({
    queryKey: boardPaperKeys.list(classId),
    queryFn: () => boardPapersApi.list(classId),
    refetchInterval: (query) => (query.state.data?.some((p) => p.running) ? 3000 : false)
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["board-papers"] });

  const upload = useMutation({
    mutationFn: () =>
      boardPapersApi.upload({
        classId,
        title: title.trim() || suggestedTitle,
        ...(subjectChoice === OTHER_SUBJECT ? { subjectName } : { subjectId: subjectChoice }),
        questionFile: questionFile!,
        answerFile: answerFile!
      }),
    onSuccess: async (paper) => {
      feedback.success("Uploaded. The AI is reading both papers and checking every answer.");
      setTitle("");
      setQuestionFile(null);
      setAnswerFile(null);
      setInputKey((k) => k + 1);
      setOpenId(paper.id);
      await refresh();
    },
    onError: (err) => feedback.error(err, "Upload failed")
  });
  const recheck = useMutation({
    mutationFn: boardPapersApi.recheck,
    onSuccess: async () => {
      feedback.success("Checking again.");
      await refresh();
    },
    onError: (err) => feedback.error(err, "Re-check failed")
  });
  const visibility = useMutation({
    mutationFn: ({ id, visible }: { id: string; visible: boolean }) => boardPapersApi.setVisible(id, visible),
    onSuccess: async (paper) => {
      feedback.success(paper.status === "hidden" ? "Hidden from students." : "Visible to students again.");
      await refresh();
    },
    onError: (err) => feedback.error(err, "Update failed")
  });
  const remove = useMutation({
    mutationFn: boardPapersApi.remove,
    onSuccess: async () => {
      feedback.success("Paper deleted.");
      await refresh();
    },
    onError: (err) => feedback.error(err, "Delete failed")
  });

  const submit = () => {
    if (!subjectName) return feedback.error(new Error("Choose or type the subject."));
    const problem = pdfProblem(questionFile, "question paper") ?? pdfProblem(answerFile, "answer paper");
    if (problem) return feedback.error(new Error(problem));
    upload.mutate();
  };

  const rows = papers.data ?? [];

  return (
    <div className="space-y-5">
      <Card padding="p-5" className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
            <ShieldCheck size={20} />
          </span>
          <div>
            <p className="font-semibold text-ink">Upload a question paper with its answer paper</p>
            <p className="text-sm text-ink-muted">
              Both are required. The AI reads the two PDFs, pairs every question with its answer, and a second AI checks
              each pair. Only questions whose answer matches are published to students. Each question keeps its printed
              year, section and number (e.g. “2025 · Section A · Q2”).
            </p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-3">
            <SelectField
              label="Subject"
              value={subjectChoice}
              onChange={(e) => setSubjectChoice(e.target.value)}
              options={[
                ...subjects.map((s) => ({ value: s.id, label: s.name })),
                { value: OTHER_SUBJECT, label: "Other (type a name)" }
              ]}
            />
            {subjectChoice === OTHER_SUBJECT ? (
              <TextField label="Subject name" value={otherSubject} onChange={(e) => setOtherSubject(e.target.value)} placeholder="e.g. Science" maxLength={100} />
            ) : null}
          </div>
          <TextField
            label="Title students see"
            hint={`Optional. Defaults to “${suggestedTitle}”.`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={suggestedTitle}
            maxLength={255}
          />
          <div className="hidden xl:col-span-2 xl:block" />
          <FileField
            label="Question paper (PDF)"
            hint={`Up to ${PYQ_MAX_MB} MB`}
            accept=".pdf,application/pdf"
            inputKey={inputKey}
            file={questionFile}
            onFile={setQuestionFile}
          />
          <FileField
            label="Answer paper (PDF)"
            hint="Marking scheme or solutions for the same paper"
            accept=".pdf,application/pdf"
            inputKey={inputKey}
            file={answerFile}
            onFile={setAnswerFile}
          />
        </div>
        <Button variant="accent" icon={<Upload size={16} />} loading={upload.isPending} disabled={!questionFile || !answerFile} onClick={submit}>
          Upload and check
        </Button>
      </Card>

      {papers.isLoading && <SkeletonList rows={3} className="h-20" />}
      {papers.error && <Notice tone="danger">Failed to load question papers.</Notice>}
      {papers.data && rows.length === 0 && (
        <EmptyState
          icon={<FileQuestion size={22} />}
          title="No question papers yet"
          message="Upload a question paper with its answer paper. Matched questions appear in the student app."
        />
      )}

      {rows.map((paper) => (
        <PaperCard
          key={paper.id}
          paper={paper}
          open={openId === paper.id}
          onToggle={() => setOpenId(openId === paper.id ? null : paper.id)}
          onRecheck={async () => {
            const ok = await feedback.confirm(
              `Check "${paper.title}" again? Both papers are read again and students' answers to it are cleared.`,
              { confirmLabel: "Re-check" }
            );
            if (ok) recheck.mutate(paper.id);
          }}
          onVisible={(visible) => visibility.mutate({ id: paper.id, visible })}
          onDelete={async () => {
            const ok = await feedback.confirm(
              `Delete "${paper.title}"? This removes both PDFs, every question and students' answers to it.`,
              { confirmLabel: "Delete", danger: true }
            );
            if (ok) remove.mutate(paper.id);
          }}
          busy={recheck.isPending || visibility.isPending || remove.isPending}
        />
      ))}
    </div>
  );
}

function FileLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line bg-surface px-3 text-xs font-semibold text-ink shadow-sm transition-colors hover:border-line-strong hover:bg-surface-muted"
    >
      {label}
    </a>
  );
}

function PaperCard({
  paper,
  open,
  onToggle,
  onRecheck,
  onVisible,
  onDelete,
  busy
}: {
  paper: BoardPaper;
  open: boolean;
  onToggle: () => void;
  onRecheck: () => void;
  onVisible: (visible: boolean) => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const s = paper.match_summary;
  const status = STATUS[paper.status] ?? STATUS.failed;
  const heldBack = s ? s.questions - s.published : 0;
  const details = [paper.subject_name, paper.year ? String(paper.year) : null].filter(Boolean).join(" · ");

  return (
    <Card padding="p-0" className="overflow-hidden">
      <div className="flex flex-wrap items-start gap-3 px-4 py-4 text-sm">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-muted">
          {paper.running ? <Loader2 size={18} className="animate-spin" /> : <FileCheck2 size={18} />}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-semibold text-ink">{paper.title}</span>
            <StatusChip tone={status.tone}>{status.label}</StatusChip>
          </div>
          <p className="text-xs text-ink-muted">
            {details}
            {paper.question_pages ? ` · questions ${paper.question_pages} p.` : ""}
            {paper.answer_pages ? ` · answers ${paper.answer_pages} p.` : ""}
          </p>
          {paper.running ? (
            <p className="text-xs font-medium text-info">{paper.stage || "Working…"}</p>
          ) : paper.error_message ? (
            <p className="text-xs font-medium text-danger">{paper.error_message}</p>
          ) : s ? (
            <div className="space-y-1">
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink">
                <span>
                  <b className="tabular-nums">{s.questions}</b> questions
                </span>
                <span className="text-success">
                  <b className="tabular-nums">{s.matched}</b> matched
                </span>
                {heldBack > 0 ? (
                  <span className="text-warning">
                    <b className="tabular-nums">{heldBack}</b> held back
                  </span>
                ) : null}
                {s.extra_answers > 0 ? (
                  <span className="text-ink-muted">
                    <b className="tabular-nums">{s.extra_answers}</b> answers without a question
                  </span>
                ) : null}
              </p>
              <p className={`text-xs ${paper.status === "mismatch" ? "font-medium text-danger" : "text-ink-muted"}`}>{s.verdict}</p>
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <FileLink href={paper.question_file_url} label="Question paper" />
          <FileLink href={paper.answer_file_url} label="Answer paper" />
          {s ? (
            <Button size="sm" variant="secondary" icon={open ? <ChevronUp size={14} /> : <ChevronDown size={14} />} onClick={onToggle}>
              Review
            </Button>
          ) : null}
          {!paper.running ? (
            <Button size="sm" variant="secondary" icon={<RotateCw size={14} />} disabled={busy} onClick={onRecheck}>
              Re-check
            </Button>
          ) : null}
          {paper.status === "published" || paper.status === "hidden" ? (
            <Button
              size="sm"
              variant="secondary"
              icon={paper.status === "published" ? <EyeOff size={14} /> : <Eye size={14} />}
              disabled={busy}
              onClick={() => onVisible(paper.status === "hidden")}
            >
              {paper.status === "published" ? "Hide" : "Show"}
            </Button>
          ) : null}
          <Button size="sm" variant="soft-danger" icon={<Trash2 size={14} />} disabled={busy || paper.running} onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>
      {open && s ? <PaperReview paperId={paper.id} /> : null}
    </Card>
  );
}

type Filter = "all" | "held";

function PaperReview({ paperId }: { paperId: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const detail = useQuery({ queryKey: boardPaperKeys.detail(paperId), queryFn: () => boardPapersApi.get(paperId) });
  const questions = detail.data?.questions ?? [];
  const held = questions.filter((q) => !q.published);
  const shown = filter === "held" ? held : questions;

  return (
    <div className="space-y-3 border-t border-line bg-surface-muted/40 px-4 py-4">
      {detail.isLoading ? <SkeletonList rows={3} className="h-16" /> : null}
      {detail.error ? <Notice tone="danger">Failed to load the questions.</Notice> : null}
      {detail.data ? (
        <>
          <Tabs<Filter>
            tabs={[
              { key: "all", label: "All questions", count: questions.length },
              { key: "held", label: "Held back", count: held.length }
            ]}
            active={filter}
            onChange={setFilter}
          />
          {shown.length === 0 ? (
            <p className="flex items-center gap-2 py-2 text-sm text-success">
              <CheckCircle2 size={16} /> Every question matched its answer and is published.
            </p>
          ) : null}
          <ol className="space-y-2">
            {shown.map((q) => (
              <QuestionRow key={q.id} q={q} />
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}

function QuestionRow({ q }: { q: BoardPaperQuestion }) {
  const match = MATCH[q.match_status] ?? MATCH.unsure;
  const correct = q.options?.find((o) => o.key === q.correct_option);
  return (
    <li className="rounded-control border border-line bg-surface p-3 text-sm">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-semibold text-ink">{q.label}</span>
        {q.chapter ? <span className="text-xs text-ink-muted">{q.chapter}</span> : null}
        <span className="text-xs text-ink-muted">
          {q.qtype === "mcq" ? "MCQ" : "Written"}
          {q.marks ? ` · ${q.marks} mark${q.marks === 1 ? "" : "s"}` : ""}
          {q.page ? ` · p. ${q.page}` : ""}
        </span>
        <span className="ml-auto">
          <StatusChip tone={match.tone}>{match.label}</StatusChip>
        </span>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">Question</p>
          <p className="whitespace-pre-wrap text-ink">{q.question_text}</p>
          {q.options?.length ? (
            <ul className="mt-1 space-y-0.5 text-ink-muted">
              {q.options.map((o) => (
                <li key={o.key} className={o.key === q.correct_option ? "font-semibold text-success" : ""}>
                  ({o.key}) {o.text}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
            Answer paper{q.answer_page ? ` · p. ${q.answer_page}` : ""}
          </p>
          {q.answer_text ? <p className="whitespace-pre-wrap text-ink">{q.answer_text}</p> : <p className="text-ink-subtle">—</p>}
          {correct ? <p className="mt-1 text-xs font-semibold text-success">Correct option: ({correct.key}) {correct.text}</p> : null}
        </div>
      </div>
      {q.match_note && q.match_status !== "matched" ? <p className="mt-2 text-xs text-warning">{q.match_note}</p> : null}
    </li>
  );
}
