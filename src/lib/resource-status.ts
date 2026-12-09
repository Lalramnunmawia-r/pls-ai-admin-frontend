import type { Tone } from "@/components/ui/badge";

/** Backend prefix on a completed row whose text couldn't be indexed (see resource_worker.py). */
export const NOT_AI_READY_PREFIX = "Not AI-searchable: ";

const FILE_TYPES = new Set(["pdf", "doc", "docx", "ppt", "pptx"]);

export type AiIndexState = {
  kind: "ready" | "not-searchable" | "failed";
  tone: Tone;
  label: string;
  detail: string;
  /** Re-running processing may fix it (e.g. after installing LibreOffice or fixing the file). */
  retryable: boolean;
};

type Row = { resource_type: string; status: string; pinecone_vectors: number; error_message?: string | null };

/**
 * Whether the AI tutor can read an uploaded resource. Null while it is still processing, and for
 * videos/links (they are indexed by title and notes only, so there is nothing to report).
 */
export function aiIndexState(row: Row): AiIndexState | null {
  const status = row.status.trim().toLowerCase();
  const message = (row.error_message ?? "").trim();

  if (status === "failed") {
    return {
      kind: "failed",
      tone: "danger",
      label: "Failed",
      detail: message || "Processing failed. Retry, or upload it as a PDF.",
      retryable: true
    };
  }
  if (status !== "completed" || !FILE_TYPES.has(row.resource_type.toLowerCase())) return null;

  if (row.pinecone_vectors > 0) {
    const n = row.pinecone_vectors;
    return { kind: "ready", tone: "success", label: "AI-ready", detail: `${n} chunk${n === 1 ? "" : "s"} indexed`, retryable: false };
  }
  const reason = message.startsWith(NOT_AI_READY_PREFIX) ? message.slice(NOT_AI_READY_PREFIX.length) : message;
  return {
    kind: "not-searchable",
    tone: "warning",
    label: "Not AI-searchable",
    detail: reason || "No text was indexed. Retry to index it.",
    retryable: true
  };
}
