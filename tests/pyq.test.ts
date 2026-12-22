import { describe, expect, it } from "vitest";
import { PYQ_MAX_BYTES, bookletKind, isPyq, makeSolutionLookup, pyqBookletTitle, validatePyqFile } from "../src/lib/pyq";

const part = (subject_name: string, over: Partial<{ subject_id: string | null; status: string; pinecone_vectors: number }> = {}) => ({
  subject_name,
  subject_id: null,
  status: "completed",
  pinecone_vectors: 10,
  ...over
});

describe("PYQ solutions", () => {
  it("treats a missing kind as a question booklet", () => {
    expect(bookletKind({})).toBe("questions");
    expect(bookletKind({ kind: "solutions" })).toBe("solutions");
  });

  it("matches solution parts by subject id or case-insensitive name", () => {
    const has = makeSolutionLookup([
      { kind: "solutions", parts: [part("PHYSICS"), part("Chem", { subject_id: "s-chem" })] },
      { kind: "questions", parts: [part("Biology")] }
    ]);
    expect(has(part("Physics "))).toBe(true);
    expect(has(part("Chemistry", { subject_id: "s-chem" }))).toBe(true);
    expect(has(part("Biology"))).toBe(false);
  });

  it("ignores solution parts that are not indexed yet", () => {
    const has = makeSolutionLookup([
      { kind: "solutions", parts: [part("Physics", { status: "processing" }), part("Biology", { pinecone_vectors: 0 })] }
    ]);
    expect(has(part("Physics"))).toBe(false);
    expect(has(part("Biology"))).toBe(false);
  });
});

describe("PYQ helpers", () => {
  it("identifies PYQ resources by label", () => {
    expect(isPyq({ label: "pyq" })).toBe(true);
    expect(isPyq({ label: "question_bank" })).toBe(false);
  });

  it("accepts PDF, Word and PowerPoint files", () => {
    for (const name of ["a.pdf", "b.DOC", "c.docx", "d.ppt", "e.pptx"]) {
      expect(validatePyqFile({ name })).toBeNull();
    }
  });

  it("rejects missing files and other formats", () => {
    expect(validatePyqFile(null)).toBe("Choose a file.");
    expect(validatePyqFile({ name: "notes.txt" })).toMatch(/PDF, Word/);
  });

  it("always accepts files up to 25 MB and rejects larger ones", () => {
    expect(PYQ_MAX_BYTES).toBe(25 * 1024 * 1024);
    expect(validatePyqFile({ name: "a.pdf", size: PYQ_MAX_BYTES })).toBeNull();
    expect(validatePyqFile({ name: "a.pdf", size: PYQ_MAX_BYTES + 1 })).toBe("The file is larger than 25 MB.");
  });
});

describe("pyqBookletTitle", () => {
  it("uses the file name without extension when no title is typed", () => {
    expect(pyqBookletTitle("  ", "Class 10 2024.pdf", 3)).toBe("Class 10 2024");
  });
  it("uses the typed title for a single file", () => {
    expect(pyqBookletTitle("Question Bank", "qb.docx", 1)).toBe("Question Bank");
  });
  it("prefixes the typed title to each file name for several files", () => {
    expect(pyqBookletTitle("Question Bank", "2023.pdf", 2)).toBe("Question Bank — 2023");
  });
});
