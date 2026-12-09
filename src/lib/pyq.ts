/** PYQ (previous-year question paper) documents: subject-wide uploads with label "pyq". */
export const PYQ_LABEL = "pyq";
export const PYQ_ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx";
const PYQ_EXTENSIONS = PYQ_ACCEPT.split(",");

export function isPyq(row: { label: string }): boolean {
  return row.label === PYQ_LABEL;
}

/** Matches PYQ_MAX_UPLOAD_MB in the microservice: booklets up to this size are always accepted. */
export const PYQ_MAX_MB = 25;
export const PYQ_MAX_BYTES = PYQ_MAX_MB * 1024 * 1024;

export function validatePyqFile(file: { name: string; size?: number } | null): string | null {
  if (!file) return "Choose a file.";
  const name = file.name.toLowerCase();
  if (!PYQ_EXTENSIONS.some((ext) => name.endsWith(ext))) {
    return "Upload a PDF, Word (.doc/.docx) or PowerPoint (.ppt/.pptx) file.";
  }
  if (file.size !== undefined && file.size > PYQ_MAX_BYTES) {
    return `The file is larger than ${PYQ_MAX_MB} MB.`;
  }
  return null;
}

const stripExtension = (name: string) => name.replace(/\.[^.]+$/, "").trim() || name;

/**
 * Booklet title for one of several files uploaded together. No title typed → the file name;
 * one file → the typed title; several files → "title — file name" so each stays distinct.
 */
export function pyqBookletTitle(title: string, fileName: string, fileCount: number): string {
  const typed = title.trim();
  const base = stripExtension(fileName);
  if (!typed) return base;
  return fileCount > 1 ? `${typed} — ${base}` : typed;
}

type PartLike = { subject_id: string | null; subject_name: string; status: string; pinecone_vectors: number };
type BookletLike = { kind?: string; parts: PartLike[] };

export const bookletKind = (b: { kind?: string }): "questions" | "solutions" =>
  b.kind === "solutions" ? "solutions" : "questions";

/**
 * Whether the tutor has official solutions for a question part. Mirrors the backend match:
 * an indexed solutions part of the same class with the same subject id or (case-insensitive) name.
 */
export function makeSolutionLookup(booklets: BookletLike[]): (part: PartLike) => boolean {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const b of booklets) {
    if (bookletKind(b) !== "solutions") continue;
    for (const p of b.parts) {
      if (p.status !== "completed" || p.pinecone_vectors <= 0) continue;
      if (p.subject_id) ids.add(p.subject_id);
      names.add(p.subject_name.trim().toLowerCase());
    }
  }
  return (part) => (part.subject_id !== null && ids.has(part.subject_id)) || names.has(part.subject_name.trim().toLowerCase());
}
