import type { ReactNode } from "react";

const TOKEN = /\[([^\]\n]{1,24})\]/g;

/** Renders redaction placeholders such as "[ชื่อ]" or "[เบอร์โทร]" as visible chips. */
export function renderRedacted(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const at = match.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(
      <span
        key={at}
        className="mx-0.5 inline-block rounded-md border border-dashed border-accent-ink/50 bg-accent-soft px-1 text-[0.85em] font-medium text-accent-ink"
        title="ข้อมูลส่วนตัวที่ระบบลบออกแล้ว"
      >
        {match[0]}
      </span>,
    );
    last = at + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
