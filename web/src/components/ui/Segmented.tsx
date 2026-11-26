import { useRef, type KeyboardEvent } from "react";
import { cx } from "../../lib/cx";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

/**
 * Tabs that filter one list (ARIA tabs pattern, arrow keys move between tabs).
 * `controls` is the id of the panel the tabs filter.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  controls,
}: {
  label: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  controls?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = options.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };

  return (
    <div role="tablist" aria-label={label} className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-line bg-subtle p-1">
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={controls}
            aria-label={option.count !== undefined ? `${option.label} (${option.count})` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cx(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-sm font-medium transition-colors",
              selected ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink",
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span className={cx("rounded-full px-1.5 text-xs tabular-nums", selected ? "bg-accent-soft text-accent-ink" : "bg-line text-ink-2")}>
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
