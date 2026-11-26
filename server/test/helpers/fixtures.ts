import type { Pool } from "../../src/db/pool.js";
import { withTransaction } from "../../src/db/transaction.js";
import type { Embedder } from "../../src/embeddings/embedder.js";
import { dataPaths, loadCatalog, loadFaqDocuments, loadOrders } from "../../src/ingest/data-files.js";
import { syncDocuments } from "../../src/ingest/indexer.js";
import { loadManualDocuments } from "../../src/ingest/manual-loader.js";
import { upsertOrder } from "../../src/orders/order-repository.js";
import { orderSourceDocuments } from "../../src/orders/render-order.js";
import { productSourceDocument } from "../../src/products/product.js";
import { FIXTURE_DATA_DIR } from "./test-config.js";

/** Loads the fixture orders and indexes the fixture manual, FAQ, products and order sections. */
export async function indexFixtureKnowledge(pool: Pool, embedders: Embedder[]): Promise<void> {
  const paths = dataPaths(FIXTURE_DATA_DIR);
  const catalog = await loadCatalog(paths.products);
  const orders = await loadOrders(paths.orders, catalog);
  await withTransaction(pool, async (transaction) => {
    for (const order of orders) await upsertOrder(transaction, order);
  });
  await syncDocuments(pool, embedders, "manual", await loadManualDocuments(paths.manualDir));
  await syncDocuments(pool, embedders, "faq", await loadFaqDocuments(paths.faq));
  await syncDocuments(
    pool,
    embedders,
    "product",
    catalog.products.map((product) => productSourceDocument(product, catalog)),
  );
  // Order sections get vectors here (the seed skips them), so the scoping tests also cover vector search.
  await syncDocuments(pool, embedders, "order", orders.flatMap(orderSourceDocuments));
}
