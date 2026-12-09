import { describe, expect, it } from "vitest";
import { aiIndexState } from "../src/lib/resource-status";

const row = (over: Partial<{ resource_type: string; status: string; pinecone_vectors: number; error_message: string | null }>) => ({
  resource_type: "pdf",
  status: "completed",
  pinecone_vectors: 0,
  error_message: null,
  ...over
});

describe("aiIndexState", () => {
  it("marks indexed documents AI-ready with a chunk count", () => {
    expect(aiIndexState(row({ pinecone_vectors: 12 }))).toMatchObject({ kind: "ready", label: "AI-ready", detail: "12 chunks indexed", retryable: false });
    expect(aiIndexState(row({ pinecone_vectors: 1 }))?.detail).toBe("1 chunk indexed");
  });

  it("shows the backend reason, without its prefix, when a completed file has no vectors", () => {
    const state = aiIndexState(row({ resource_type: "PPT", error_message: "Not AI-searchable: Converting .ppt files requires LibreOffice" }));
    expect(state).toMatchObject({ kind: "not-searchable", tone: "warning", retryable: true });
    expect(state?.detail).toBe("Converting .ppt files requires LibreOffice");
  });

  it("treats a legacy completed file with no vectors and no message as not searchable", () => {
    expect(aiIndexState(row({ resource_type: "docx" }))).toMatchObject({ kind: "not-searchable", retryable: true });
  });

  it("surfaces failures with their message, or a fallback", () => {
    expect(aiIndexState(row({ status: "failed", error_message: "Task queue down" }))).toMatchObject({ kind: "failed", detail: "Task queue down" });
    expect(aiIndexState(row({ status: "failed" }))?.detail).toMatch(/Retry/);
  });

  it("reports nothing while processing, or for videos and links", () => {
    expect(aiIndexState(row({ status: "pending" }))).toBeNull();
    expect(aiIndexState(row({ status: "processing" }))).toBeNull();
    expect(aiIndexState(row({ resource_type: "youtube" }))).toBeNull();
    expect(aiIndexState(row({ resource_type: "link" }))).toBeNull();
    expect(aiIndexState(row({ resource_type: "link", status: "failed" }))?.kind).toBe("failed");
  });
});
