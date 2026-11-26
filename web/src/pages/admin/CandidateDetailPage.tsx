import type { QaCandidateDetail } from "@cs/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link, useParams } from "react-router";
import { useApi } from "../../api/ApiContext";
import { ApiRequestError } from "../../api/errors";
import { READ_ONLY_TEXT } from "../../components/ReadOnlyNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { PageHeader, SectionTitle } from "../../components/ui/PageHeader";
import { SkeletonRows } from "../../components/ui/Skeleton";
import { ErrorState, Notice } from "../../components/ui/States";
import { AlertIcon, CheckCircleIcon, ChevronLeftIcon, EyeOffIcon, KeyIcon, LockIcon, XCircleIcon } from "../../components/ui/icons";
import { queryKeys, useCandidate } from "../../hooks/queries";
import { cx } from "../../lib/cx";
import { describeError } from "../../lib/errors";
import { formatDateTime, formatTime } from "../../lib/format";
import { CANDIDATE_STATUS_LABEL, SALES_CHANNEL_VIA } from "../../lib/labels";
import { describeRedactions } from "../../lib/redaction";
import { renderRedacted } from "../../lib/transcript";
import { useAdminAuth } from "../../state/AdminAuth";
import { statusTone } from "./ReviewQueuePage";

function Transcript({ candidate }: { candidate: QaCandidateDetail }) {
  const redaction = describeRedactions(candidate.redactions)?.replace("ออกก่อนประมวลผล", "ออกก่อนบันทึกลงฐานข้อมูล");
  return (
    <section className="card p-5" aria-labelledby="transcript-title">
      <SectionTitle id="transcript-title" aside={<span className="font-mono">{candidate.chat_id}</span>}>
        แชทต้นฉบับ (ลบข้อมูลส่วนตัวแล้ว)
      </SectionTitle>
      {redaction ? (
        <Notice tone="accent" icon={<EyeOffIcon className="size-4" />} className="mb-4">
          {redaction}
        </Notice>
      ) : null}
      <ol className="space-y-3">
        {candidate.transcript.map((m, i) => {
          const agent = m.from === "agent";
          return (
            <li key={i} className={cx("flex flex-col", agent ? "items-end" : "items-start")}>
              <span className="mb-0.5 text-xs text-ink-3">
                {agent ? "เจ้าหน้าที่ CS" : "ลูกค้า"} · {formatTime(m.at)}
              </span>
              <p
                className={cx(
                  "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm",
                  agent ? "rounded-tr-md bg-accent-soft text-ink" : "rounded-tl-md bg-subtle text-ink",
                )}
              >
                {renderRedacted(m.text)}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function ReviewPanel({ candidate }: { candidate: QaCandidateDetail }) {
  const api = useApi();
  const auth = useAdminAuth();
  const queryClient = useQueryClient();
  const noteId = useId();
  const [note, setNote] = useState("");

  const review = useMutation({
    mutationFn: (action: "approve" | "reject") => {
      const body = note.trim() ? { note: note.trim() } : {};
      return action === "approve" ? api.approveCandidate(candidate.id, body) : api.rejectCandidate(candidate.id, body);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<QaCandidateDetail>(queryKeys.candidate(candidate.id), (prev) => (prev ? { ...prev, ...updated } : prev));
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error) => {
      // Someone else may have reviewed it: reload the latest state.
      if (error instanceof ApiRequestError && error.code === "INVALID_STATE") {
        void queryClient.invalidateQueries({ queryKey: queryKeys.candidate(candidate.id) });
      }
    },
  });

  if (candidate.status !== "pending") {
    return (
      <div className="space-y-3">
        <Notice
          tone={candidate.status === "approved" ? "good" : "neutral"}
          icon={candidate.status === "approved" ? <CheckCircleIcon /> : <XCircleIcon />}
          title={`${CANDIDATE_STATUS_LABEL[candidate.status]}${candidate.reviewed_at ? ` เมื่อ ${formatDateTime(candidate.reviewed_at)}` : ""}`}
        >
          {candidate.status === "approved"
            ? "Q&A นี้อยู่ในฐานความรู้แล้ว และถูกอ้างเป็นแหล่งที่มาประเภท “จากแชทที่อนุมัติแล้ว”"
            : "Q&A นี้จะไม่ถูกนำเข้าฐานความรู้"}
          {candidate.review_note ? <p className="mt-1 text-ink">บันทึกผู้ตรวจ: {candidate.review_note}</p> : null}
        </Notice>
        {review.isSuccess ? <p className="text-sm text-good-ink">บันทึกผลการตรวจแล้ว</p> : null}
      </div>
    );
  }

  const disabled = !auth.isAdmin || review.isPending;

  return (
    <div className="space-y-3">
      {!auth.isAdmin ? (
        <Notice
          icon={<LockIcon />}
          title={READ_ONLY_TEXT}
          action={
            <Button size="sm" icon={<KeyIcon />} onClick={auth.openDialog}>
              ใส่ token
            </Button>
          }
        >
          ผู้เยี่ยมชมดูรายการนี้ได้ แต่อนุมัติหรือปฏิเสธไม่ได้
        </Notice>
      ) : null}
      <div>
        <label htmlFor={noteId} className="mb-1 block text-sm font-medium text-ink">
          บันทึกผลการตรวจ (ไม่บังคับ)
        </label>
        <textarea
          id={noteId}
          rows={2}
          maxLength={500}
          value={note}
          disabled={!auth.isAdmin}
          onChange={(e) => setNote(e.target.value)}
          className="field text-sm disabled:opacity-60"
          placeholder="เช่น ข้อมูลเก่า นโยบายเปลี่ยนแล้ว"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<CheckCircleIcon />} disabled={disabled} onClick={() => review.mutate("approve")}>
          อนุมัติและนำเข้าฐานความรู้
        </Button>
        <Button variant="danger" icon={<XCircleIcon />} disabled={disabled} onClick={() => review.mutate("reject")}>
          ปฏิเสธ
        </Button>
      </div>
      <div aria-live="polite">
        {review.isError ? (
          <Notice tone="warn" icon={<AlertIcon />} title={describeError(review.error).title}>
            {describeError(review.error).detail}
          </Notice>
        ) : null}
      </div>
    </div>
  );
}

export function CandidateDetailPage() {
  const { candidateId = "" } = useParams();
  const candidate = useCandidate(candidateId);

  return (
    <>
      <Link to="/admin/review" className="mb-4 inline-flex items-center gap-1 text-sm text-accent-ink hover:underline">
        <ChevronLeftIcon />
        กลับไปคิวตรวจแชท
      </Link>
      {candidate.isPending ? (
        <div className="card p-5">
          <SkeletonRows rows={8} />
        </div>
      ) : candidate.isError ? (
        <div className="card">
          <ErrorState error={candidate.error} onRetry={() => void candidate.refetch()} />
        </div>
      ) : (
        <>
          <PageHeader
            eyebrow={
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone={statusTone(candidate.data.status)}>{CANDIDATE_STATUS_LABEL[candidate.data.status]}</Badge>
                แชท{SALES_CHANNEL_VIA[candidate.data.channel]} · สร้างเมื่อ {formatDateTime(candidate.data.created_at)}
              </span>
            }
            title="ตรวจ Q&A จากแชท"
          />
          <div className="grid gap-6 lg:grid-cols-2">
            <Transcript candidate={candidate.data} />
            <section className="card space-y-4 p-5 lg:sticky lg:top-6 lg:self-start" aria-labelledby="qa-title">
              <SectionTitle id="qa-title">Q&A ที่ระบบสรุป</SectionTitle>
              <div>
                <p className="text-xs font-medium text-ink-3">คำถาม</p>
                <p className="mt-0.5 font-medium text-ink">{renderRedacted(candidate.data.question)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-ink-3">คำตอบ</p>
                <p className="mt-0.5 text-ink-2">{renderRedacted(candidate.data.answer)}</p>
              </div>
              <p className="text-xs text-ink-3">ตรวจกับนโยบายร้านและข้อมูลสินค้าก่อนอนุมัติ แชทเก่าอาจมีข้อมูลที่ล้าสมัยหรือแอดมินตอบผิด Q&A ที่อนุมัติจะใช้ตอบลูกค้าทุกคน จึงต้องไม่มีเลขคำสั่งซื้อหรือรายละเอียดเฉพาะราย</p>
              <div className="border-t border-line pt-4">
                <ReviewPanel candidate={candidate.data} />
              </div>
            </section>
          </div>
        </>
      )}
    </>
  );
}
