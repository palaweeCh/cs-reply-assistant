import type { AskRequest } from "@cs/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation, useNavigationType, useSearchParams } from "react-router";
import { useApi } from "../api/ApiContext";
import { AnswerCard } from "../components/ask/AnswerCard";
import { AskError } from "../components/ask/AskError";
import { HistoryList } from "../components/ask/HistoryList";
import { OrderCard } from "../components/ask/OrderCard";
import { OrderPicker } from "../components/ask/OrderPicker";
import { QuestionForm } from "../components/ask/QuestionForm";
import { SuggestedQuestions } from "../components/ask/SuggestedQuestions";
import { PageHeader } from "../components/ui/PageHeader";
import { Skeleton } from "../components/ui/Skeleton";
import { CheckCircleIcon, DocumentIcon, EyeOffIcon } from "../components/ui/icons";
import { queryKeys, useOrders, useQuota } from "../hooks/queries";
import { formatTime } from "../lib/format";
import { useAskHistory } from "../state/AskHistory";

function QuotaLine() {
  const quota = useQuota();
  if (!quota.data) return null;
  return (
    <span>
      วันนี้ถามได้อีก <strong className="font-medium text-ink-2">{quota.data.remaining_today}</strong> จาก {quota.data.limit_today} คำถาม
      (เริ่มนับใหม่ {formatTime(quota.data.resets_at)} น.)
    </span>
  );
}

function Intro() {
  const steps = [
    { icon: <EyeOffIcon className="size-4" />, text: "ลบชื่อ เบอร์โทร ที่อยู่ อีเมล เลขบัตร และเลขบัญชีออกจากข้อความลูกค้าก่อนประมวลผล" },
    { icon: <DocumentIcon className="size-4" />, text: "ใช้เฉพาะข้อมูลกลาง (นโยบายร้าน สินค้า FAQ) กับคำสั่งซื้อที่เลือก ไม่เห็นคำสั่งซื้ออื่น" },
    { icon: <CheckCircleIcon className="size-4" />, text: "ร่างข้อความสุภาพที่คัดลอกไปส่งลูกค้าได้ทันที พร้อมหลักฐานให้ CS ตรวจก่อนส่ง" },
  ];
  return (
    <div className="card p-5">
      <p className="font-medium text-ink">ข้อความตอบลูกค้าจะแสดงที่นี่</p>
      <ul className="mt-3 space-y-2.5">
        {steps.map((s) => (
          <li key={s.text} className="flex gap-3 text-sm text-ink-2">
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-ink">{s.icon}</span>
            <span className="pt-0.5">{s.text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-ink-3">ถ้าไม่มีข้อมูลเรื่องนั้น ระบบจะให้ข้อความขอเวลาตรวจสอบไว้ส่งลูกค้า และบอก CS ว่าควรถามทีมไหน แทนการเดา</p>
    </div>
  );
}

function AnswerSkeleton() {
  return (
    <div className="card space-y-4 p-5" role="status" aria-label="กำลังค้นหาและสร้างคำตอบ">
      <p className="text-sm text-ink-3">กำลังค้นหาข้อมูลและร่างข้อความตอบลูกค้า...</p>
      <Skeleton className="h-5 w-24 rounded-full" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-3/5" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}

export function AskPage() {
  const api = useApi();
  const queryClient = useQueryClient();
  const history = useAskHistory();
  const orders = useOrders();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigationType = useNavigationType();
  // The picked order lives in state, so what the picker shows is exactly what the next ask sends.
  // The URL only mirrors it (shareable links); react-router applies setParams as a transition, so
  // reading the order back from the URL could still return the previous value right after a pick.
  const [orderId, setOrderId] = useState<string | null>(() => params.get("order"));
  const [question, setQuestion] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() => history.entries[0]?.response.id ?? null);
  const [lastRequest, setLastRequest] = useState<AskRequest | null>(null);

  // Follow the URL only when it changed from outside: back/forward or a link, never our own replace.
  useEffect(() => {
    if (navigationType !== "REPLACE") setOrderId(params.get("order"));
  }, [location.key]); // once per navigation; params and navigationType belong to that same navigation

  const setOrder = (id: string | null) => {
    setOrderId(id);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === null) next.delete("order");
        else next.set("order", id);
        return next;
      },
      { replace: true },
    );
  };

  const ask = useMutation({
    mutationFn: (request: AskRequest) => api.ask(request),
    onSuccess: (response, request) => {
      history.add({
        response,
        typedQuestion: request.question,
        orderId: request.order_id,
        askedAt: new Date().toISOString(),
        rating: null,
      });
      setSelectedId(response.id);
      queryClient.setQueryData(queryKeys.quota, response.quota);
      setQuestion((current) => (current.trim() === request.question ? "" : current));
    },
  });

  const submit = (text: string) => {
    const request: AskRequest = { order_id: orderId, question: text };
    setLastRequest(request);
    ask.mutate(request);
  };

  const selected = history.entries.find((e) => e.response.id === selectedId) ?? null;

  return (
    <>
      <PageHeader
        title="ตอบลูกค้า"
        description="ลูกค้าทักมาถามเรื่องสินค้า คำสั่งซื้อ การจัดส่ง หรือการคืนสินค้า วางข้อความนั้นลงไป ระบบจะร่างข้อความตอบที่ส่งให้ลูกค้าได้ทันที พร้อมหลักฐานจากนโยบายร้าน ข้อมูลสินค้า FAQ ข้อมูลคำสั่งซื้อ และแชทเก่าที่ผ่านการอนุมัติ ให้ตรวจก่อนส่ง"
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          <section className="card space-y-4 p-5" aria-label="คำสั่งซื้อและข้อความของลูกค้า">
            <OrderPicker orders={orders.data} loading={orders.isPending} value={orderId} onChange={setOrder} />
            {orders.isError ? (
              <p className="text-sm text-bad-ink">โหลดรายการคำสั่งซื้อไม่สำเร็จ ยังร่างคำตอบจากข้อมูลกลางได้</p>
            ) : null}
            <OrderCard orderId={orderId} />
            <div className="border-t border-line pt-4">
              <QuestionForm
                value={question}
                onChange={setQuestion}
                onSubmit={submit}
                pending={ask.isPending}
                quotaLine={<QuotaLine />}
              />
              <SuggestedQuestions
                orderId={orderId}
                disabled={ask.isPending}
                onPick={(q) => {
                  setQuestion(q);
                  submit(q);
                }}
              />
            </div>
          </section>

          <section aria-label="คำตอบ" aria-live="polite" aria-busy={ask.isPending} className="space-y-4">
            {ask.isPending ? <AnswerSkeleton /> : null}
            {!ask.isPending && ask.isError ? (
              <AskError
                error={ask.error}
                onRetry={() => lastRequest && ask.mutate(lastRequest)}
                onResetOrder={() => {
                  setOrder(null);
                  ask.reset();
                }}
              />
            ) : null}
            {!ask.isPending && selected ? (
              <AnswerCard key={selected.response.id} entry={selected} onRated={(rating) => history.setRating(selected.response.id, rating)} />
            ) : null}
            {!ask.isPending && !selected && !ask.isError ? <Intro /> : null}
          </section>
        </div>

        <aside className="lg:sticky lg:top-6 lg:self-start">
          <HistoryList
            entries={history.entries}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              ask.reset();
            }}
          />
        </aside>
      </div>
    </>
  );
}
