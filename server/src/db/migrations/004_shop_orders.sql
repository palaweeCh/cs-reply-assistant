-- The knowledge base moves from HR offices to an online shop: a CS agent picks a shopper's order
-- instead of a customer office. See docs/ARCHITECTURE.md › Order scoping.

-- Everything below is derived from data/ and reloaded by the seed; the old HR knowledge, chats, cached
-- answers, eval runs and PII report no longer describe this product. Query logs, feedback, usage
-- counters and budget holds are kept: they carry spend history for the monthly budget.
TRUNCATE chunk_embeddings, chunks, documents, qa_candidates, chats, answer_cache, eval_runs, pii_report;

-- Fictional sample orders (data/orders.json). No personal data: the destination province only.
-- `details` holds the items (with product names resolved at load time), discounts, shipping,
-- payment, timeline and notes.
CREATE TABLE orders (
  id         text PRIMARY KEY,
  channel    text NOT NULL CHECK (channel IN ('website', 'line', 'marketplace')),
  status     text NOT NULL CHECK (status IN ('awaiting_payment', 'paid', 'packing', 'shipped', 'delivered',
                                             'delivery_failed', 'returned_to_sender', 'cancelled',
                                             'return_requested', 'refunded')),
  ordered_at timestamptz NOT NULL,
  details    jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_ordered_at_idx ON orders (ordered_at DESC, id);

-- Documents and chunks: office_id becomes order_id (set only for order sections).
ALTER TABLE documents DROP CONSTRAINT documents_source_type_check;
ALTER TABLE documents ADD CONSTRAINT documents_source_type_check
  CHECK (source_type IN ('manual', 'faq', 'product', 'order', 'chat'));
DROP INDEX documents_source_type_office_idx;
ALTER TABLE documents DROP COLUMN office_id;
ALTER TABLE documents ADD COLUMN order_id text REFERENCES orders (id) ON DELETE CASCADE;
CREATE INDEX documents_source_type_order_idx ON documents (source_type, order_id);

DROP INDEX chunks_office_idx;
ALTER TABLE chunks DROP COLUMN office_id;
ALTER TABLE chunks ADD COLUMN order_id text REFERENCES orders (id) ON DELETE CASCADE;
CREATE INDEX chunks_order_idx ON chunks (order_id);

-- Past chats are shared knowledge, kept by sales channel; a candidate carries its chat's channel.
ALTER TABLE chats DROP COLUMN office_id;
ALTER TABLE chats DROP CONSTRAINT chats_channel_check;
ALTER TABLE chats ADD CONSTRAINT chats_channel_check CHECK (channel IN ('website', 'line', 'marketplace'));
ALTER TABLE qa_candidates DROP COLUMN office_id;
ALTER TABLE qa_candidates ADD COLUMN channel text NOT NULL CHECK (channel IN ('website', 'line', 'marketplace'));

-- Query logs keep their history; the office they referred to no longer exists.
ALTER TABLE query_logs DROP COLUMN office_id;
ALTER TABLE query_logs ADD COLUMN order_id text REFERENCES orders (id) ON DELETE SET NULL;

DROP TABLE offices;
