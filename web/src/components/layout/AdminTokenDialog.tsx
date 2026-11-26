import { useState, type FormEvent } from "react";
import { useAdminAuth } from "../../state/AdminAuth";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Notice } from "../ui/States";
import { AlertIcon, CheckCircleIcon, KeyIcon } from "../ui/icons";

export function AdminTokenDialog() {
  const auth = useAdminAuth();
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<"idle" | "checking" | "invalid" | "error">("idle");

  const close = () => {
    setValue("");
    setStatus("idle");
    auth.closeDialog();
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus("checking");
    try {
      const ok = await auth.saveToken(value);
      if (ok) close();
      else setStatus("invalid");
    } catch {
      setStatus("error");
    }
  };

  return (
    <Dialog
      open={auth.dialogOpen}
      onClose={close}
      title="ตั้งค่า admin token"
      description="สำหรับเจ้าของระบบเท่านั้น ผู้เยี่ยมชมดูทุกหน้าได้โดยไม่ต้องใช้ token แต่จะอนุมัติหรือปฏิเสธรายการในคิวตรวจแชทไม่ได้"
    >
      {auth.isAdmin ? (
        <div className="space-y-4">
          <Notice tone="good" icon={<CheckCircleIcon />} title="อยู่ในโหมดผู้ดูแล">
            token ถูกเก็บไว้ในแท็บนี้เท่านั้น (sessionStorage) และจะหายเมื่อปิดแท็บ
          </Notice>
          <div className="flex justify-end gap-2">
            <Button
              variant="danger"
              onClick={() => {
                auth.clearToken();
                close();
              }}
            >
              ลบ token
            </Button>
            <Button variant="primary" onClick={close}>
              เสร็จ
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="admin-token" className="mb-1.5 block text-sm font-medium text-ink">
              Admin token
            </label>
            <input
              id="admin-token"
              data-autofocus
              type="password"
              autoComplete="off"
              spellCheck={false}
              className="field font-mono"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (status !== "checking") setStatus("idle");
              }}
              aria-invalid={status === "invalid"}
              aria-describedby="admin-token-help"
            />
            <p id="admin-token-help" className="mt-1.5 text-xs text-ink-3">
              ระบบจะตรวจ token กับเซิร์ฟเวอร์ก่อนบันทึก และส่งเป็น <code className="font-mono">Authorization: Bearer</code>
            </p>
          </div>
          <div aria-live="polite">
            {status === "invalid" ? (
              <Notice tone="warn" icon={<AlertIcon />}>
                token นี้ไม่ใช่ admin token
              </Notice>
            ) : null}
            {status === "error" ? (
              <Notice tone="bad" icon={<AlertIcon />}>
                ตรวจ token ไม่สำเร็จ เพราะเชื่อมต่อเซิร์ฟเวอร์ไม่ได้
              </Notice>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button onClick={close}>ยกเลิก</Button>
            <Button type="submit" variant="primary" icon={<KeyIcon />} disabled={value.trim() === "" || status === "checking"}>
              {status === "checking" ? "กำลังตรวจ..." : "ตรวจและบันทึก"}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
