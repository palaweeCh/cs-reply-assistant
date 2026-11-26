import type { ReactNode } from "react";
import { describeError } from "../../lib/errors";
import { cx } from "../../lib/cx";
import { Button } from "./Button";
import { AlertIcon, InfoIcon, RefreshIcon, XCircleIcon } from "./icons";

export function EmptyState({ title, children, icon, className }: { title: string; children?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="mb-3 grid size-11 place-items-center rounded-full bg-subtle text-ink-3">{icon ?? <InfoIcon className="size-5" />}</div>
      <p className="font-medium text-ink">{title}</p>
      {children ? <div className="mt-1 max-w-md text-sm text-ink-3">{children}</div> : null}
    </div>
  );
}

/** Error panel for a failed read. Shows Thai wording per error code and a retry button when it can help. */
export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const view = describeError(error);
  return (
    <div role="alert" className={cx("flex flex-col items-center justify-center px-6 py-10 text-center", className)}>
      <div
        className={cx(
          "mb-3 grid size-11 place-items-center rounded-full",
          view.tone === "bad" ? "bg-bad-soft text-bad-ink" : "bg-warn-soft text-warn-ink",
        )}
      >
        {view.tone === "bad" ? <XCircleIcon className="size-5" /> : <AlertIcon className="size-5" />}
      </div>
      <p className="font-medium text-ink">{view.title}</p>
      <p className="mt-1 max-w-md text-sm text-ink-3">{view.detail}</p>
      {onRetry && view.canRetry ? (
        <Button className="mt-4" size="sm" icon={<RefreshIcon />} onClick={onRetry}>
          ลองอีกครั้ง
        </Button>
      ) : null}
    </div>
  );
}

export function Notice({
  tone = "neutral",
  icon,
  title,
  children,
  className,
  action,
}: {
  tone?: "neutral" | "accent" | "good" | "warn" | "bad";
  icon?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const tones = {
    neutral: "bg-subtle border-line text-ink-2",
    accent: "bg-accent-soft border-transparent text-ink",
    good: "bg-good-soft border-transparent text-ink",
    warn: "bg-warn-soft border-transparent text-ink",
    bad: "bg-bad-soft border-transparent text-ink",
  } as const;
  const iconTone = {
    neutral: "text-ink-3",
    accent: "text-accent-ink",
    good: "text-good-ink",
    warn: "text-warn-ink",
    bad: "text-bad-ink",
  } as const;
  return (
    <div className={cx("flex gap-3 rounded-xl border px-4 py-3 text-sm", tones[tone], className)}>
      {icon ? <span className={cx("mt-0.5 shrink-0", iconTone[tone])}>{icon}</span> : null}
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        {children ? <div className={cx(title ? "mt-0.5" : "", "text-ink-2")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}
