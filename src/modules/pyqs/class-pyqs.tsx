"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpenCheck, CheckCircle2, ExternalLink, FileQuestion, Plus, RotateCw, Trash2 } from "lucide-react";
import { contentApi, qk, type PyqBooklet, type PyqKind, type PyqPart, type V2Subject } from "@/lib/api/admin-v2";
import { useFeedback } from "@/components/ui/feedback";
import { MultiFileField, SelectField, TextField } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, Notice, SkeletonList } from "@/components/ui/layout";
import { StatusBadge } from "../common/status-badge";
import { Badge } from "@/components/ui/badge";
import { PYQ_ACCEPT, PYQ_MAX_MB, bookletKind, makeSolutionLookup, pyqBookletTitle, validatePyqFile } from "@/lib/pyq";

const isBusy = (status: string) => status === "pending" || status === "processing";

/** Pending for 2+ minutes means the job never reached a worker (e.g. Redis/Celery was down). */
const STALE_PENDING_MS = 2 * 60 * 1000;
const canRetry = (row: PyqBooklet) =>
  row.status === "failed" ||
  (row.status === "pending" && !!row.created_at && Date.now() - new Date(row.created_at).getTime() > STALE_PENDING_MS);

function bookletNote(row: PyqBooklet): string {
  if (row.status === "completed") {
    const n = row.parts.length;
    const found = `${n} subject${n === 1 ? "" : "s"} found · ${row.pinecone_vectors} passages indexed`;
    return bookletKind(row) === "solutions" ? `${found} · used by the AI tutor only` : found;
  }
  if (row.status === "failed") return row.error_message ? `Failed: ${row.error_message}` : "Processing failed — retry, or upload as PDF";
  if (canRetry(row)) return "Waiting for the worker — processing starts automatically when it is running.";
  return "Splitting by subject and indexing for the AI tutor…";
}

function pages(part: PyqPart): string {
  if (!part.page_start) return "";
  return part.page_end && part.page_end !== part.page_start ? `p. ${part.page_start}–${part.page_end}` : `p. ${part.page_start}`;
}

const KIND_OPTIONS: { value: PyqKind; label: string }[] = [
  { value: "questions", label: "Question booklet (students read it)" },
  { value: "solutions", label: "Solutions booklet (AI tutor only)" }
];

/**
 * PYQ booklets for a class. The admin uploads one booklet; the worker splits it into one
 * part per subject (Mathematics, Physics, …) so students study and ask the AI per subject.
 * A matching solutions booklet (same layout) is indexed the same way; the tutor uses it to
 * check answers and guide hint-first, and students never see it.
 */
/** Subject select values besides a class subject's id. */
const DETECT_SUBJECT = "";
const OTHER_SUBJECT = "__other__";

export function ClassPyqs({ classId, subjects }: { classId: string; subjects: V2Subject[] }) {
  const queryClient = useQueryClient();
  const feedback = useFeedback();
  const [kind, setKind] = useState<PyqKind>("questions");
  const [subjectChoice, setSubjectChoice] = useState(DETECT_SUBJECT);
  const [otherSubject, setOtherSubject] = useState("");
  // What the upload sends: a class subject's id, a typed name, or neither (detect headings).
  const chosenSubject =
    subjectChoice === OTHER_SUBJECT
      ? { subjectName: otherSubject.trim() || undefined }
      : subjectChoice
        ? { subjectId: subjectChoice }
        : {};
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [fileInputKey, setFileInputKey] = useState(0);

  const booklets = useQuery({
    queryKey: qk.pyqs(classId),
    queryFn: () => contentApi.pyqs(classId),
    // Poll while a booklet is still being split/indexed so its subjects appear without a refresh.
    refetchInterval: (query) => (query.state.data?.some((r) => isBusy(r.status)) ? 5000 : false)
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: qk.pyqs(classId) });

  const add = useMutation({
    // One booklet per file, uploaded one after another; a failed file doesn't stop the rest.
    mutationFn: async () => {
      const failed: { file: File; error: unknown }[] = [];
      for (const file of files) {
        try {
          await contentApi.uploadPyq({
            classId,
            title: pyqBookletTitle(title, file.name, files.length),
            file,
            kind,
            ...chosenSubject
          });
        } catch (error) {
          failed.push({ file, error });
        }
      }
      return { uploaded: files.length - failed.length, failed };
    },
    onSuccess: async ({ uploaded, failed }) => {
      if (uploaded > 0) {
        const what = kind === "solutions" ? "Solutions" : uploaded === 1 ? "Booklet" : "Booklets";
        const count = uploaded > 1 ? `${uploaded} ${what.toLowerCase()}` : what;
        feedback.success(
          kind === "solutions"
            ? `${count} uploaded. They are being split by subject and indexed for the AI tutor.`
            : `${count} uploaded. ${uploaded === 1 ? "It is" : "They are"} being split by subject and indexed.`
        );
      }
      for (const { file, error } of failed) feedback.error(error, `Upload failed: ${file.name}`);
      // Keep only the files that failed selected, so the admin can retry them.
      setFiles(failed.map((f) => f.file));
      if (!failed.length) setTitle("");
      setFileInputKey((k) => k + 1);
      await refresh();
    }
  });
  const remove = useMutation({
    mutationFn: contentApi.deleteResource,
    onSuccess: async () => {
      feedback.success("Booklet deleted.");
      await refresh();
    },
    onError: (err) => feedback.error(err, "Delete failed")
  });
  const retry = useMutation({
    mutationFn: contentApi.retryResource,
    onSuccess: async () => {
      feedback.success("Processing restarted.");
      await refresh();
    },
    onError: (err) => feedback.error(err, "Retry failed")
  });

  const submit = () => {
    if (!files.length) return feedback.error(new Error("Choose at least one file."));
    if (subjectChoice === OTHER_SUBJECT && !otherSubject.trim()) {
      return feedback.error(new Error("Type the subject name, or choose “Detect from subject headings”."));
    }
    for (const file of files) {
      const problem = validatePyqFile(file);
      if (problem) return feedback.error(new Error(files.length > 1 ? `${file.name}: ${problem}` : problem));
    }
    add.mutate();
  };

  const rows = booklets.data ?? [];
  const hasSolutions = makeSolutionLookup(rows);

  return (
    <div className="space-y-5">
      <Card padding="p-5" className="space-y-4">
        <div>
          <p className="font-semibold text-ink">Upload PYQ booklets</p>
          <p className="text-sm text-ink-muted">
            Upload the whole class booklet. It is split by subject automatically (each subject starts with its heading, e.g.
            “PHYSICS · 5 Chapters · 84 Questions”). If a file is for one subject only, choose that subject instead and the
            whole file is filed under it. You can select several files at once; each becomes its own booklet.
          </p>
          <p className="mt-1 text-sm text-ink-muted">
            For solutions, upload a separate solutions booklet with the same subject headings. The AI tutor uses it to check
            answers and give hints first. Students never see it.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <SelectField label="Type" value={kind} onChange={(e) => setKind(e.target.value as PyqKind)} options={KIND_OPTIONS} />
          <div className="space-y-3">
            <SelectField
              label="Subject"
              value={subjectChoice}
              onChange={(e) => setSubjectChoice(e.target.value)}
              hint={
                subjectChoice === DETECT_SUBJECT
                  ? "Split by the subject headings inside the file."
                  : subjects.length === 0 && subjectChoice === OTHER_SUBJECT
                    ? "This class has no subjects in Content yet, so type the name."
                    : "The whole file is filed under this subject."
              }
              options={[
                { value: DETECT_SUBJECT, label: "Detect from subject headings" },
                ...subjects.map((s) => ({ value: s.id, label: s.name })),
                { value: OTHER_SUBJECT, label: "Other (type a name)" }
              ]}
            />
            {subjectChoice === OTHER_SUBJECT ? (
              <TextField
                label="Subject name"
                value={otherSubject}
                onChange={(e) => setOtherSubject(e.target.value)}
                placeholder="e.g. Chemistry"
                maxLength={100}
              />
            ) : null}
          </div>
          <TextField
            label="Title"
            hint={files.length > 1 ? "Optional. Added before each file name." : "Optional. Defaults to the file name."}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Question Bank 2021 – 2026"
          />
          <MultiFileField
            label="Files"
            hint={`PDF, Word or PowerPoint, up to ${PYQ_MAX_MB} MB each · select one or more`}
            accept={PYQ_ACCEPT}
            inputKey={fileInputKey}
            files={files}
            onFiles={setFiles}
          />
        </div>
        {files.some((f) => !f.name.toLowerCase().endsWith(".pdf")) ? (
          <Notice tone="warning">
            Word and PowerPoint files can only be converted to plain text on this server, so students won&apos;t see
            the original layout, symbols or tables. For the exact look, upload a PDF instead (in Word: File → Save as
            → PDF).
          </Notice>
        ) : null}
        <Button variant="accent" icon={<Plus size={16} />} loading={add.isPending} onClick={submit}>
          {kind === "solutions"
            ? "Upload solutions"
            : files.length > 1
              ? `Upload ${files.length} booklets`
              : "Upload booklet"}
        </Button>
      </Card>

      {booklets.isLoading && <SkeletonList rows={3} className="h-16" />}
      {booklets.error && <Notice tone="danger">Failed to load PYQs.</Notice>}
      {booklets.data && rows.length === 0 && (
        <EmptyState icon={<FileQuestion size={22} />} title="No PYQs yet" message="Booklets you upload for this class appear here, split by subject." />
      )}
      {rows.map((row) => {
        const href = row.view_pdf_url || row.file_url;
        const isSolutions = bookletKind(row) === "solutions";
        return (
          <Card key={row.id} padding="p-0" className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-muted">
                {isSolutions ? <BookOpenCheck size={18} /> : <FileQuestion size={18} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-medium text-ink">
                  <span className="truncate">{row.title}</span>
                  <Badge tone={isSolutions ? "info" : "neutral"}>{isSolutions ? "Solutions" : "Questions"}</Badge>
                </p>
                <p className="truncate text-xs text-ink-muted">
                  {row.resource_type.toUpperCase()}
                  {row.total_pages ? ` · ${row.total_pages} pages` : ""} · {bookletNote(row)}
                </p>
              </div>
              <StatusBadge status={row.status} />
              <div className="flex gap-1.5">
                {href && (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line bg-surface px-3 text-xs font-semibold text-ink shadow-sm transition-colors hover:border-line-strong hover:bg-surface-muted"
                  >
                    <ExternalLink size={14} /> Open
                  </a>
                )}
                {canRetry(row) && (
                  <Button size="sm" variant="secondary" icon={<RotateCw size={14} />} disabled={retry.isPending} onClick={() => retry.mutate(row.id)}>
                    Retry
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="soft-danger"
                  icon={<Trash2 size={14} />}
                  disabled={remove.isPending}
                  onClick={async () => {
                    const ok = await feedback.confirm(
                      isSolutions
                        ? `Delete "${row.title}"? The AI tutor will no longer have these official solutions.`
                        : `Delete "${row.title}"? This removes the booklet, every subject part, its AI index and students' chats about it.`,
                      { confirmLabel: "Delete", danger: true }
                    );
                    if (ok) remove.mutate(row.id);
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
            {row.parts.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-line bg-surface-muted/40 px-4 py-3">
                {row.parts.map((part) => {
                  const solved = !isSolutions && hasSolutions(part);
                  const note = isSolutions ? "" : solved ? " · official solutions available to the tutor" : " · no solutions uploaded yet";
                  return (
                    <a
                      key={part.id}
                      href={part.view_pdf_url ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                      title={`${part.pinecone_vectors} passages indexed${note}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink shadow-sm transition-colors hover:border-line-strong"
                    >
                      {part.subject_name}
                      <span className="text-ink-muted">{pages(part)}</span>
                      {solved && <CheckCircle2 size={13} className="text-success" aria-label="Solutions available" />}
                    </a>
                  );
                })}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
