import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EvalFileSchema } from "../../src/eval/eval-file.js";
import {
  dataPaths,
  loadCompanyWithAllowlist,
  loadFaqDocuments,
  loadCatalog,
  loadOrders,
  loadSuggestedQuestions,
  readJsonFile,
} from "../../src/ingest/data-files.js";
import { loadManualDocuments } from "../../src/ingest/manual-loader.js";
import { renderOrderSections } from "../../src/orders/render-order.js";
import { redact } from "../../src/pii/redact.js";
import { productSourceDocument } from "../../src/products/product.js";

// The real knowledge base: none of it is personal data, so the redactor must leave all of it alone.
const DATA_DIR = fileURLToPath(new URL("../../../data/", import.meta.url));
const paths = dataPaths(DATA_DIR);

async function corpus(): Promise<{ source: string; text: string }[]> {
  const texts: { source: string; text: string }[] = [];
  for (const document of await loadManualDocuments(paths.manualDir)) {
    texts.push({ source: document.sourceRef, text: `${document.title}\n${document.content}` });
  }
  const catalog = await loadCatalog(paths.products);
  for (const product of catalog.products) {
    const document = productSourceDocument(product, catalog);
    texts.push({ source: document.sourceRef, text: `${document.title}\n${document.content}` });
  }
  for (const document of await loadFaqDocuments(paths.faq)) texts.push({ source: document.sourceRef, text: document.content });
  for (const [key, questions] of Object.entries(await loadSuggestedQuestions(paths.suggestedQuestions))) {
    for (const question of questions) texts.push({ source: `suggested:${key}`, text: question });
  }
  // Orders hold no personal data by design: no name, phone, email or street address.
  for (const order of await loadOrders(paths.orders, catalog)) {
    for (const section of renderOrderSections(order)) texts.push({ source: section.source_ref, text: section.content });
  }
  for (const item of await readJsonFile(paths.evalQuestions, EvalFileSchema)) {
    if (item.category !== "pii_in_question") texts.push({ source: item.id, text: item.question });
  }
  return texts;
}

describe("redactor precision on the knowledge base", () => {
  it("redacts nothing in texts that hold no personal data", async () => {
    const company = await loadCompanyWithAllowlist(DATA_DIR);
    const texts = await corpus();
    const falseRedactions = texts.flatMap(({ source, text }) =>
      redact(text, { allowlist: company.allowlist }).spans.map((span) => `${source}: ${span.type} "${span.value}"`),
    );
    expect(texts.length).toBeGreaterThan(200);
    expect(falseRedactions).toEqual([]);
  });
});
