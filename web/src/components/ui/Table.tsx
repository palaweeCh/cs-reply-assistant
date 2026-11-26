import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

/**
 * Table wrapper: scrolls sideways inside its card on narrow screens, never the page.
 * `relative` makes it the containing block for absolutely positioned children (e.g. sr-only text), which
 * would otherwise escape the scroll container and widen the page.
 */
export function DataTable({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  return (
    <div className={cx("relative -mx-px overflow-x-auto", className)} role="region" aria-label={label} tabIndex={0}>
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th scope="col" className={cx("border-b border-line bg-subtle/70 px-3 py-2 text-xs font-medium whitespace-nowrap text-ink-3", className)}>
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cx("border-b border-line px-3 py-2.5 align-top text-ink-2", className)}>{children}</td>;
}
