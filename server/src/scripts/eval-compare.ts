import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SearchMode } from "@cs/shared";
import { createAppContext } from "../app-context.js";
import { loadConfigFromProcess } from "../config/load-env.js";
import type { EmbedderName } from "../embeddings/embedder.js";
import { compareReportMarkdown } from "../eval/compare-markdown.js";
import { EvalFileSchema } from "../eval/eval-file.js";
import { insertEvalRun, type EvalRunInput } from "../eval/eval-repository.js";
import { runEval } from "../eval/eval-runner.js";
import { dataPaths, readJsonFile } from "../ingest/data-files.js";

const REPORT_PATH = fileURLToPath(new URL("../../../docs/EVAL_RESULTS.md", import.meta.url));
const CONFIGURATIONS: { mode: SearchMode; embedder: EmbedderName }[] = [
  { mode: "keyword", embedder: "e5-small" },
  { mode: "vector", embedder: "e5-small" },
  { mode: "vector", embedder: "bge-m3" },
  { mode: "hybrid", embedder: "e5-small" },
  { mode: "hybrid", embedder: "bge-m3" },
];

const config = loadConfigFromProcess();
const context = await createAppContext(config);
try {
  const questionFile = dataPaths(config.dataDir).evalQuestions;
  const items = await readJsonFile(questionFile, EvalFileSchema);
  const runs: EvalRunInput[] = [];
  for (const configuration of CONFIGURATIONS) {
    const run = await runEval(context.search, items, {
      ...configuration,
      answerService: null,
      answerModelName: null,
      allowlist: context.appDeps.company?.allowlist ?? [],
    });
    await insertEvalRun(context.pool, run);
    console.log(`[eval:compare] ${run.label}: ${JSON.stringify(run.retrieval)}`);
    runs.push(run);
  }
  const relativeQuestionFile = path.relative(path.resolve(REPORT_PATH, "../.."), questionFile);
  await writeFile(REPORT_PATH, compareReportMarkdown(runs, new Date(), relativeQuestionFile));
  console.log(`[eval:compare] wrote ${REPORT_PATH}`);
} finally {
  await context.pool.end();
}
