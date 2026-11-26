// Small figure components that follow the dataviz rules: one accent hue, thin marks with a 4px rounded
// data end, values in text tokens (never in the series colour), and a hover/focus tooltip on each mark.
import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

/** Stat tile: label, value (proportional figures), optional sub line. */
export function StatTile({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cx("card px-4 py-3.5", className)}>
      <p className="text-sm text-ink-3">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-ink">{value}</p>
      {sub ? <div className="mt-0.5 text-xs text-ink-3">{sub}</div> : null}
    </div>
  );
}

/** Tooltip shown on hover or keyboard focus of its group. Values lead, labels follow. */
export function MarkTooltip({ value, label }: { value: string; label: string }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-full left-0 z-10 mb-1.5 hidden w-max max-w-[16rem] rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left shadow-pop group-hover:block group-focus-visible:block"
    >
      <span className="block text-sm font-semibold text-ink tabular-nums">{value}</span>
      <span className="block text-xs text-ink-3">{label}</span>
    </span>
  );
}

/** Meter: one ratio against a limit. The track is a lighter step of the fill's own ramp. */
export function Meter({ ratio, label, valueText }: { ratio: number; label: string; valueText: string }) {
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-valuetext={valueText}
      className="group relative h-2.5 w-full rounded-full bg-viz-track/60"
      tabIndex={0}
    >
      <div className="h-full rounded-full bg-viz-accent" style={{ width: `${pct}%` }} />
      <MarkTooltip value={valueText} label={label} />
    </div>
  );
}

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  /** Text shown at the bar tip and in the tooltip. */
  display: string;
}

/**
 * Horizontal bars for one nominal series: every bar wears the same accent hue (no legend box — the
 * heading names the series). Value sits at the bar tip.
 */
export function BarList({ data, max, ariaLabel }: { data: BarDatum[]; max?: number; ariaLabel: string }) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <ul aria-label={ariaLabel} className="space-y-2.5">
      {data.map((d) => (
        <li key={d.key} className="grid grid-cols-[minmax(6rem,9rem)_minmax(0,1fr)] items-center gap-3">
          <span className="truncate text-sm text-ink-2" title={d.label}>
            {d.label}
          </span>
          <span className="group relative flex items-center gap-2 py-1" tabIndex={0} role="img" aria-label={`${d.label}: ${d.display}`}>
            <span className="relative h-3 flex-1">
              <span
                className="absolute inset-y-0 left-0 rounded-r-[4px] bg-viz-accent transition-opacity group-hover:opacity-80"
                style={{ width: `${(d.value / top) * 100}%`, minWidth: d.value > 0 ? 3 : 0 }}
              />
            </span>
            <span className="w-12 shrink-0 text-right text-sm font-medium text-ink tabular-nums">{d.display}</span>
            <MarkTooltip value={d.display} label={d.label} />
          </span>
        </li>
      ))}
    </ul>
  );
}
