import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { usePoliteness } from "../../hooks/usePoliteness";
import { copyText } from "../../lib/clipboard";
import { cx } from "../../lib/cx";
import { applyPoliteness, type Politeness } from "../../lib/politeness";
import { Button } from "../ui/Button";
import { CheckIcon, DocumentIcon } from "../ui/icons";

const OPTIONS: { value: Politeness; label: string }[] = [
  { value: "ka", label: "ค่ะ" },
  { value: "krab", label: "ครับ" },
];

/** ค่ะ/ครับ switch: a two-option radio group (arrow keys move the choice). */
function PolitenessSwitch({ value, onChange }: { value: Politeness; onChange: (value: Politeness) => void }) {
  const labelId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const next = (index + 1) % OPTIONS.length;
    onChange(OPTIONS[next]!.value);
    refs.current[next]?.focus();
  };

  return (
    <div className="flex items-center gap-2">
      <span id={labelId} className="text-xs text-ink-3">
        ลงท้ายด้วย
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="inline-flex rounded-lg border border-line bg-subtle p-0.5">
        {OPTIONS.map((option, index) => {
          const checked = option.value === value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => onChange(option.value)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={cx(
                "rounded-md px-2.5 py-0.5 text-sm transition-colors",
                checked ? "bg-surface font-medium text-ink shadow-card" : "text-ink-3 hover:text-ink",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The reply the CS agent sends to the customer as is: shown and copied with the chosen particle. */
export function CustomerReply({ reply }: { reply: string }) {
  const titleId = useId();
  const [politeness, setPoliteness] = usePoliteness();
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const text = applyPoliteness(reply, politeness);

  useEffect(() => {
    if (copy === "idle") return;
    const timer = setTimeout(() => setCopy("idle"), 2500);
    return () => clearTimeout(timer);
  }, [copy]);

  const onCopy = async () => setCopy((await copyText(text)) ? "copied" : "failed");

  return (
    <section aria-labelledby={titleId} className="rounded-xl border border-accent-ink/30 bg-accent-soft/40">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-accent-ink/20 px-4 py-2.5">
        <h3 id={titleId} className="text-sm font-semibold text-ink">
          ข้อความตอบลูกค้า (คัดลอกไปส่งได้เลย)
        </h3>
        <div className="flex items-center gap-3">
          <PolitenessSwitch value={politeness} onChange={setPoliteness} />
          <Button size="sm" variant="primary" icon={copy === "copied" ? <CheckIcon /> : <DocumentIcon />} onClick={() => void onCopy()}>
            {copy === "copied" ? "คัดลอกแล้ว" : "คัดลอก"}
          </Button>
        </div>
      </div>
      <p data-testid="customer-reply" className="px-4 py-3 text-[16px] leading-[1.8] whitespace-pre-line text-ink">
        {text}
      </p>
      <p aria-live="polite" className={cx("px-4 pb-2 text-xs", copy === "failed" ? "text-bad-ink" : "sr-only")}>
        {copy === "copied" ? "คัดลอกข้อความตอบลูกค้าแล้ว" : copy === "failed" ? "คัดลอกไม่สำเร็จ กรุณาเลือกข้อความแล้วคัดลอกเอง" : ""}
      </p>
    </section>
  );
}
