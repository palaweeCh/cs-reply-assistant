import { useSuggestedQuestions } from "../../hooks/queries";
import { Skeleton } from "../ui/Skeleton";

export function SuggestedQuestions({ orderId, onPick, disabled }: { orderId: string | null; onPick: (q: string) => void; disabled: boolean }) {
  const suggested = useSuggestedQuestions(orderId);
  // The server returns [] for an order without its own list; then the block is not shown at all.
  if (suggested.isSuccess && suggested.data.questions.length === 0) return null;

  return (
    <div className="mt-4">
      <p className="mb-2 text-xs font-medium text-ink-3">ตัวอย่างข้อความจากลูกค้า (กดแล้วร่างคำตอบทันที)</p>
      {suggested.isPending ? (
        <div className="flex flex-wrap gap-2" role="status" aria-label="กำลังโหลดคำถามแนะนำ">
          <Skeleton className="h-8 w-40 rounded-full" />
          <Skeleton className="h-8 w-56 rounded-full" />
          <Skeleton className="h-8 w-48 rounded-full" />
        </div>
      ) : suggested.isError ? (
        <p className="text-sm text-ink-3">โหลดคำถามแนะนำไม่สำเร็จ พิมพ์คำถามเองได้เลย</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {suggested.data.questions.map((q) => (
            <li key={q}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPick(q)}
                className="rounded-full border border-line-strong bg-surface px-3 py-1 text-left text-sm text-ink-2 transition-colors hover:border-accent-ink hover:text-accent-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {q}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
