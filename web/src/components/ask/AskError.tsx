import { describeAskError } from "../../lib/errors";
import { Button } from "../ui/Button";
import { Notice } from "../ui/States";
import { AlertIcon, RefreshIcon, XCircleIcon } from "../ui/icons";
import { ApiRequestError } from "../../api/errors";

export function AskError({ error, onRetry, onResetOrder }: { error: unknown; onRetry: () => void; onResetOrder: () => void }) {
  const view = describeAskError(error);
  const orderMissing = error instanceof ApiRequestError && error.code === "ORDER_NOT_FOUND";
  return (
    <div role="alert">
      <Notice
        tone={view.tone}
        icon={view.tone === "bad" ? <XCircleIcon /> : <AlertIcon />}
        title={view.title}
        action={
          view.canRetry ? (
            <Button size="sm" icon={<RefreshIcon />} onClick={onRetry}>
              ลองอีกครั้ง
            </Button>
          ) : orderMissing ? (
            <Button size="sm" onClick={onResetOrder}>
              ล้างการเลือกคำสั่งซื้อ
            </Button>
          ) : null
        }
      >
        {view.detail}
      </Notice>
    </div>
  );
}
