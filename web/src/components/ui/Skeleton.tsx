import { cx } from "../../lib/cx";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} aria-hidden="true" />;
}

/** A loading placeholder for a block of rows. Announces "loading" once for screen readers. */
export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cx("space-y-3", className)} role="status" aria-label="กำลังโหลด">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cx("h-10", i % 3 === 2 ? "w-4/5" : "w-full")} />
      ))}
    </div>
  );
}
