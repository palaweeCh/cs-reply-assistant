import { useAdminAuth } from "../state/AdminAuth";
import { Button } from "./ui/Button";
import { Notice } from "./ui/States";
import { KeyIcon, LockIcon } from "./ui/icons";

export const READ_ONLY_TEXT = "โหมดดูอย่างเดียว — ต้องใช้ admin token";

export function ReadOnlyNotice({ detail }: { detail: string }) {
  const auth = useAdminAuth();
  if (auth.isAdmin) return null;
  return (
    <Notice
      tone="neutral"
      icon={<LockIcon />}
      title={READ_ONLY_TEXT}
      action={
        <Button size="sm" icon={<KeyIcon />} onClick={auth.openDialog}>
          ใส่ token
        </Button>
      }
    >
      {detail}
    </Notice>
  );
}
