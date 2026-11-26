import { useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../lib/cx";
import { Button } from "../ui/Button";
import { SendIcon } from "../ui/icons";

export const QUESTION_MIN = 2;
export const QUESTION_MAX = 500;

export function QuestionForm({
  value,
  onChange,
  onSubmit,
  pending,
  quotaLine,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (question: string) => void;
  pending: boolean;
  quotaLine?: ReactNode;
}) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const length = value.trim().length;
  const valid = length >= QUESTION_MIN && length <= QUESTION_MAX;

  const submit = () => {
    setTouched(true);
    if (!valid || pending) return;
    setTouched(false);
    onSubmit(value.trim());
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter is a newline; never send while an IME is composing.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const showTooShort = touched && length < QUESTION_MIN;

  return (
    <form onSubmit={onFormSubmit} noValidate>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        วางหรือพิมพ์ข้อความที่ลูกค้าแจ้งมา
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={QUESTION_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="เช่น สั่งไปตั้งแต่วันจันทร์ ยังไม่ได้ของเลยค่ะ"
        aria-invalid={showTooShort}
        aria-describedby={`${id}-hint ${id}-count`}
        className="field min-h-[96px] resize-y text-[15px]"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 text-xs text-ink-3">
          <p id={`${id}-hint`} className={cx(showTooShort && "font-medium text-bad-ink")}>
            {showTooShort ? `พิมพ์ข้อความอย่างน้อย ${QUESTION_MIN} ตัวอักษร` : "กด Enter เพื่อส่ง · Shift+Enter เพื่อขึ้นบรรทัดใหม่"}
          </p>
          {quotaLine ? <div className="mt-0.5">{quotaLine}</div> : null}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <span id={`${id}-count`} className={cx("text-xs tabular-nums", length > QUESTION_MAX - 50 ? "text-warn-ink" : "text-ink-3")}>
            <span className="sr-only">จำนวนตัวอักษร </span>
            {value.length}/{QUESTION_MAX}
          </span>
          <Button type="submit" variant="primary" icon={<SendIcon />} disabled={pending || (touched && !valid)}>
            {pending ? "กำลังร่างคำตอบ..." : "ร่างคำตอบ"}
          </Button>
        </div>
      </div>
    </form>
  );
}
