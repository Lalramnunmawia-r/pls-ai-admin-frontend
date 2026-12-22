"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ImagePlus, RefreshCw, Trash2, X } from "lucide-react";
import { contentApi, type QuizQuestion } from "@/lib/api/admin-v2";
import { QUESTION_IMAGE_ACCEPT, validateQuestionImage } from "@/lib/question-form";
import { useFeedback } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";

/** Object URL for a local file, revoked when the file changes or the component unmounts. */
function usePreviewUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

/** The question's diagram, sized to sit inside a card. */
export function QuestionImage({ src, alt = "Question diagram" }: { src: string; alt?: string }) {
  return (
    <a href={src} target="_blank" rel="noreferrer" className="block w-fit" title="Open full size">
      {/* eslint-disable-next-line @next/next/no-img-element -- remote R2 URL, no Next image loader configured */}
      <img src={src} alt={alt} className="max-h-64 max-w-full rounded-control border border-line bg-surface object-contain" />
    </a>
  );
}

/** Hidden file input + a button that opens it; validates before handing the file on. */
function PickImageButton({
  label,
  icon,
  onPick,
  loading,
  size = "sm"
}: {
  label: string;
  icon: React.ReactNode;
  onPick: (file: File) => void;
  loading?: boolean;
  size?: "sm" | "md";
}) {
  const feedback = useFeedback();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={QUESTION_IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // allow picking the same file again
          if (!file) return;
          const problem = validateQuestionImage(file);
          if (problem) return feedback.error(new Error(problem));
          onPick(file);
        }}
      />
      <Button size={size} variant="secondary" icon={icon} loading={loading} onClick={() => input.current?.click()}>
        {label}
      </Button>
    </>
  );
}

/** Image field for the upload form: pick, preview, clear. Uploaded together with the question. */
export function ImagePickerField({ file, onChange }: { file: File | null; onChange: (file: File | null) => void }) {
  const preview = usePreviewUrl(file);
  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-ink">Image (optional)</span>
      {file && preview ? (
        <div className="flex flex-wrap items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
          <img src={preview} alt="Selected diagram" className="max-h-48 max-w-full rounded-control border border-line object-contain" />
          <div className="space-y-1.5">
            <p className="max-w-[16rem] truncate text-xs text-ink-muted">{file.name}</p>
            <div className="flex gap-1.5">
              <PickImageButton label="Change" icon={<RefreshCw size={14} />} onPick={onChange} />
              <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => onChange(null)}>
                Remove
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <PickImageButton label="Add image" icon={<ImagePlus size={14} />} onPick={onChange} />
          <span className="text-xs text-ink-muted">A diagram or figure the question refers to. PNG, JPEG, WebP or GIF, up to 5 MB.</span>
        </div>
      )}
    </div>
  );
}

/** Add / replace / remove the image on a saved question. */
export function QuestionImageActions({ question, onChanged }: { question: QuizQuestion; onChanged: () => Promise<unknown> }) {
  const feedback = useFeedback();
  const upload = useMutation({
    mutationFn: (file: File) => contentApi.setQuestionImage(question.id, file),
    onSuccess: async () => {
      feedback.success("Image saved.");
      await onChanged();
    },
    onError: (err) => feedback.error(err, "Image upload failed")
  });
  const remove = useMutation({
    mutationFn: () => contentApi.removeQuestionImage(question.id),
    onSuccess: async () => {
      feedback.success("Image removed.");
      await onChanged();
    },
    onError: (err) => feedback.error(err, "Remove failed")
  });

  if (!question.image_url)
    return <PickImageButton label="Add image" icon={<ImagePlus size={14} />} onPick={(f) => upload.mutate(f)} loading={upload.isPending} />;
  return (
    <>
      <PickImageButton label="Replace image" icon={<RefreshCw size={14} />} onPick={(f) => upload.mutate(f)} loading={upload.isPending} />
      <Button
        size="sm"
        variant="ghost"
        icon={<Trash2 size={14} />}
        loading={remove.isPending}
        onClick={async () => {
          if (await feedback.confirm("Remove this question's image?", { confirmLabel: "Remove", danger: true })) remove.mutate();
        }}
      >
        Remove image
      </Button>
    </>
  );
}
