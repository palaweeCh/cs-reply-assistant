import { parseArgs } from "node:util";
import { z } from "zod";
import { createAppContext } from "../app-context.js";
import { loadConfigFromProcess } from "../config/load-env.js";
import { EMBEDDER_NAMES } from "../embeddings/embedder.js";
import { EvalFileSchema } from "../eval/eval-file.js";
import { insertEvalRun } from "../eval/eval-repository.js";
import { runEval } from "../eval/eval-runner.js";
import { createEvalAnswerService } from "../eval/eval-setup.js";
import { dataPaths, readJsonFile } from "../ingest/data-files.js";

const ArgsSchema = z.object({
  embedder: z.enum(EMBEDDER_NAMES).optional(),
  mode: z.enum(["hybrid", "vector", "keyword"]).optional(),
  "retrieval-only": z.boolean().default(false),
  label: z.string().min(1).optional(),
  file: z.string().min(1).optional(),
});

const { values } = parseArgs({
  options: {
    embedder: { type: "string" },
    mode: { type: "string" },
    "retrieval-only": { type: "boolean" },
    label: { type: "string" },
    file: { type: "string" },
  },
});
const args = ArgsSchema.parse(values);
const config = loadConfigFromProcess();
const context = await createAppContext(config);

try {
  const embedder = args.embedder ?? config.embedder;
  const mode = args.mode ?? config.searchMode;
  const items = await readJsonFile(args.file ?? dataPaths(config.dataDir).evalQuestions, EvalFileSchema);
  const run = await runEval(context.search, items, {
    mode,
    embedder,
    answerService: args["retrieval-only"] ? null : createEvalAnswerService(context, mode, embedder),
    answerModelName: context.llm.answerModel.name,
    allowlist: context.appDeps.company?.allowlist ?? [],
    label: args.label,
  });
  const runId = await insertEvalRun(context.pool, run);
  console.log(`[eval] ${run.label}: ${items.length} questions in ${(run.durationMs / 1000).toFixed(1)} s (run ${runId})`);
  console.log(`[eval] retrieval ${JSON.stringify(run.retrieval)}`);
  if (run.answer) console.log(`[eval] answer ${JSON.stringify(run.answer)}`);
  const failed = run.items.filter((item) => !item.passed);
  for (const item of failed) console.log(`[eval] FAIL ${item.question_id}: ${item.failure_reasons.join("; ")}`);
  console.log(`[eval] passed ${run.items.length - failed.length}/${run.items.length}`);
} finally {
  await context.pool.end();
}
