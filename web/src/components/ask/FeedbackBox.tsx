import { useMutation } from "@tanstack/react-query";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useApi } from "../../api/ApiContext";
import { cx } from "../../lib/cx";
import { describeError } from "../../lib/errors";
import { Button } from "../ui/Button";
import { ThumbDownIcon, ThumbUpIcon } from "../ui/icons";

export function FeedbackBox({ queryId, rating, onRated }: { queryId: string; rating: 1 | -1 | null; onRated: (rating: 1 | -1) => void }) {
  const api = useApi();
  const commentId = useId();
  const [comment, setComment] = useState("");
  const [commentSent, setCommentSent] = useState(false);

  const rate = useMutation({
    mutationFn: (value: 1 | -1) => api.sendFeedback(queryId, { rating: value }),
    onSuccess: (_data, value) => {
      setCommentSent(false);
      onRated(value);
    },
  });

  const sendComment = useMutation({
    mutationFn: () => api.sendFeedback(queryId, { rating: rating ?? 1, comment: comment.trim() }),
    onSuccess: () => {
      setCommentSent(true);
      setComment("");
    },
  });

  const error = rate.error ?? sendComment.error;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (comment.trim()) sendComment.mutate();
  };

  const choice = (value: 1 | -1, label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-pressed={rating === value}
      disabled={rate.isPending}
      onClick={() => rate.mutate(value)}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors disabled:opacity-60",
        rating === value
          ? value === 1
            ? "border-transparent bg-good-soft font-medium text-good-ink"
            : "border-transparent bg-bad-soft font-medium text-bad-ink"
          : "border-line-strong text-ink-2 hover:bg-subtle",
      )}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-1 text-sm text-ink-2">คำตอบนี้ช่วยได้ไหม</p>
        {choice(1, "มีประโยชน์", <ThumbUpIcon />)}
        {choice(-1, "ไม่มีประโยชน์", <ThumbDownIcon />)}
      </div>

      <div aria-live="polite">
        {error ? <p className="mt-2 text-sm text-bad-ink">ส่งความเห็นไม่สำเร็จ: {describeError(error).title}</p> : null}
        {rating !== null && !rate.isPending ? (
          commentSent ? (
            <p className="mt-2 text-sm text-good-ink">ขอบคุณ บันทึกความเห็นแล้ว</p>
          ) : (
            <form onSubmit={onSubmit} className="mt-3 space-y-2">
              <label htmlFor={commentId} className="block text-sm text-ink-2">
                บันทึกการให้คะแนนแล้ว อยากบอกเพิ่มไหม (ไม่บังคับ)
              </label>
              <textarea
                id={commentId}
                rows={2}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="field text-sm"
                placeholder={rating === 1 ? "อะไรที่ช่วยได้" : "คำตอบผิดหรือขาดอะไร"}
              />
              <Button type="submit" size="sm" disabled={!comment.trim() || sendComment.isPending}>
                {sendComment.isPending ? "กำลังส่ง..." : "ส่งความเห็น"}
              </Button>
            </form>
          )
        ) : null}
      </div>
    </div>
  );
}
