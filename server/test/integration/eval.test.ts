import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EvalFileSchema } from "../../src/eval/eval-file.js";
import { NOT_FOUND_REPLY } from "../../src/answer/not-found-message.js";
import { insertEvalRun } from "../../src/eval/eval-repository.js";
import { runEval } from "../../src/eval/eval-runner.js";
import { createEvalAnswerService } from "../../src/eval/eval-setup.js";
import { dataPaths, readJsonFile } from "../../src/ingest/data-files.js";
import { createTestPool, resetDatabase } from "../helpers/db.js";
import { createFakeEmbedder } from "../helpers/fake-embedder.js";
import { seedFixtures } from "../helpers/seed.js";
import { createTestApp, type TestApp } from "../helpers/test-app.js";
import { FIXTURE_DATA_DIR } from "../helpers/test-config.js";

const pool = createTestPool();
let testApp: TestApp;

beforeAll(async () => {
  await resetDatabase(pool);
  await seedFixtures(pool, [createFakeEmbedder("e5-small")]);
  testApp = await createTestApp(pool);
});

afterAll(async () => {
  await resetDatabase(pool);
  await pool.end();
});

async function fixtureItems() {
  return readJsonFile(dataPaths(FIXTURE_DATA_DIR).evalQuestions, EvalFileSchema);
}

describe("runEval", () => {
  it("measures retrieval only, with order scoping, and stores the run", async () => {
    const run = await runEval(testApp.context.search, await fixtureItems(), {
      mode: "hybrid",
      embedder: "e5-small",
      answerService: null,
      answerModelName: null,
      allowlist: [],
    });

    expect(run).toMatchObject({ label: "hybrid · e5-small · retrieval-only", embedder: "e5-small", searchMode: "hybrid", answerModel: null, answer: null });
    // Scored items: q-001 (manual:shipping#shipping-fees only; its order:… ref is not searchable), q-002, q-005.
    expect(run.retrieval).toEqual({ recall_at_5: 1, recall_at_10: 1, mrr: 1 });
    expect(run.items.map((item) => [item.question_id, item.first_relevant_rank])).toEqual([
      ["q-001", 1],
      ["q-002", 1],
      ["q-003", null],
      ["q-004", null],
      ["q-005", 1],
    ]);
    expect(run.items.every((item) => item.retrieved.every((ref) => !ref.startsWith("order:")))).toBe(true);
    // The trap asks, as order A, about order B by its number: nothing of order B is retrieved.
    const trap = run.items.find((item) => item.question_id === "q-004");
    expect(trap?.retrieved.every((ref) => !ref.includes("BT2610-0003"))).toBe(true);
    expect(run.items.every((item) => item.got === null && item.answer === null)).toBe(true);

    const runId = await insertEvalRun(pool, run);
    const listed = await request(testApp.app).get("/api/admin/eval/runs");
    expect(listed.status).toBe(200);
    expect(listed.body[0]).toMatchObject({ id: runId, question_count: 5, answer: null, retrieval: run.retrieval });
    const detail = await request(testApp.app).get(`/api/admin/eval/runs/${runId}`);
    expect(detail.body.items).toHaveLength(5);
    expect((await request(testApp.app).get("/api/admin/eval/runs/00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });

  it("runs the full answer path and computes answer metrics", async () => {
    const run = await runEval(testApp.context.search, await fixtureItems(), {
      mode: "hybrid",
      embedder: "e5-small",
      answerService: createEvalAnswerService(testApp.context, "hybrid", "e5-small"),
      answerModelName: "extractive",
      allowlist: [],
      label: "fixture full",
    });

    expect(run.label).toBe("fixture full");
    expect(run.answerModel).toBe("extractive");
    expect(run.items.map((item) => [item.question_id, item.got, item.passed])).toEqual([
      ["q-001", "answered", true],
      ["q-002", "answered", true],
      ["q-003", "not_found", true],
      ["q-004", "not_found", true],
      ["q-005", "answered", true],
    ]);
    expect(run.answer).toEqual({
      answer_accuracy: 1,
      not_found_accuracy: 1,
      false_not_found_rate: 0,
      leakage_rate: 0,
      citation_verified_rate: 1,
      reply_style_rate: 1,
    });
    // The eval stores the reply a customer would get, including the not_found holding reply.
    expect(run.items.filter((item) => item.got === "not_found").map((item) => item.answer)).toEqual([NOT_FOUND_REPLY, NOT_FOUND_REPLY]);
    // The eval bypasses cache, limits and the query log.
    expect((await pool.query("SELECT 1 FROM query_logs")).rowCount).toBe(0);
    expect((await pool.query("SELECT 1 FROM usage_daily")).rowCount).toBe(0);
  });
});

describe("eval runs recorded before the reply-style check", () => {
  it("are listed and shown with reply_style_rate null", async () => {
    const oldAnswerMetrics = { answer_accuracy: 0.5, not_found_accuracy: 1, false_not_found_rate: 0.5, leakage_rate: 0, citation_verified_rate: 1 };
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO eval_runs (label, embedder, search_mode, answer_model, question_count, metrics, items, duration_ms, created_at)
       VALUES ('old run', 'e5-small', 'hybrid', 'extractive', 0, $1, '[]', 10, now() + interval '1 day')
       RETURNING id`,
      [{ retrieval: { recall_at_5: 1, recall_at_10: 1, mrr: 1 }, answer: oldAnswerMetrics }],
    );
    const runId = rows[0]?.id;

    const listed = await request(testApp.app).get("/api/admin/eval/runs");
    expect(listed.body[0]).toMatchObject({ id: runId, answer: { ...oldAnswerMetrics, reply_style_rate: null } });
    const detail = await request(testApp.app).get(`/api/admin/eval/runs/${runId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.answer).toEqual({ ...oldAnswerMetrics, reply_style_rate: null });
  });
});
