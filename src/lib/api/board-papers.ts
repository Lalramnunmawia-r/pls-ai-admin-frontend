import { withAuth, withAuthFormData } from "./client";

// Mirrors app/api/board_papers.py in pls-ai-microservice.

export type BoardPaperStatus = "processing" | "published" | "hidden" | "mismatch" | "failed";
export type MatchStatus = "matched" | "mismatch" | "missing_answer" | "unsure";

export type MatchSummary = {
  questions: number;
  answers: number;
  matched: number;
  mismatch: number;
  missing_answer: number;
  unsure: number;
  extra_answers: number;
  published: number;
  verdict: string;
};

export type BoardPaper = {
  id: string;
  grade_id: string;
  subject_id: string | null;
  subject_name: string;
  title: string;
  year: number | null;
  question_file_url: string;
  question_file_name: string;
  question_pages: number | null;
  answer_file_url: string;
  answer_file_name: string;
  answer_pages: number | null;
  status: BoardPaperStatus;
  stage: string | null;
  running: boolean;
  match_summary: MatchSummary | null;
  error_message: string | null;
  created_at: string | null;
  processed_at: string | null;
};

export type BoardPaperQuestion = {
  id: string;
  label: string;
  chapter: string | null;
  qtype: "mcq" | "written";
  marks: number | null;
  question_text: string;
  options: { key: string; text: string }[] | null;
  correct_option: string | null;
  answer_text: string | null;
  has_figure: boolean;
  page: number | null;
  answer_page: number | null;
  match_status: MatchStatus;
  match_note: string | null;
  published: boolean;
};

export type BoardPaperDetail = BoardPaper & { questions: BoardPaperQuestion[] };

export type BoardPaperUpload = {
  classId: string;
  title: string;
  year?: number;
  subjectId?: string;
  subjectName?: string;
  questionFile: File;
  answerFile: File;
};

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body)
});

export const boardPapersApi = {
  list: (classId: string) => withAuth<BoardPaper[]>(`/admin/board-papers?grade_id=${classId}`),
  get: (id: string) => withAuth<BoardPaperDetail>(`/admin/board-papers/${id}`),
  upload: (input: BoardPaperUpload) => {
    const data = new FormData();
    data.append("grade_id", input.classId);
    data.append("title", input.title);
    if (input.year) data.append("year", String(input.year));
    if (input.subjectId) data.append("subject_id", input.subjectId);
    if (input.subjectName) data.append("subject_name", input.subjectName);
    data.append("question_file", input.questionFile);
    data.append("answer_file", input.answerFile);
    return withAuthFormData<BoardPaper>("/admin/board-papers", data);
  },
  recheck: (id: string) => withAuth<BoardPaper>(`/admin/board-papers/${id}/recheck`, json("POST")),
  setVisible: (id: string, visible: boolean) => withAuth<BoardPaper>(`/admin/board-papers/${id}`, json("PATCH", { visible })),
  remove: (id: string) => withAuth<unknown>(`/admin/board-papers/${id}`, json("DELETE"))
};

export const boardPaperKeys = {
  list: (classId: string) => ["board-papers", classId] as const,
  detail: (id: string) => ["board-papers", "detail", id] as const
};
