-- Initial schema: knowledge base, chats and review, usage, eval. See docs/ARCHITECTURE.md › Database.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE offices (
  id             text PRIMARY KEY,
  name           text NOT NULL,
  short_name     text NOT NULL,
  industry       text NOT NULL,
  plan           text NOT NULL CHECK (plan IN ('Starter', 'Business', 'Enterprise')),
  employee_count integer NOT NULL CHECK (employee_count >= 0),
  settings       jsonb NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_ref   text NOT NULL UNIQUE,
  source_type  text NOT NULL CHECK (source_type IN ('manual', 'faq', 'office', 'chat')),
  office_id    text REFERENCES offices (id) ON DELETE CASCADE,
  title        text NOT NULL,
  content      text NOT NULL,
  content_hash text NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_source_type_office_idx ON documents (source_type, office_id);

CREATE TABLE chunks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id   uuid NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
  office_id     text REFERENCES offices (id) ON DELETE CASCADE,
  chunk_index   integer NOT NULL,
  content       text NOT NULL,
  search_tokens text NOT NULL,
  search_tsv    tsvector GENERATED ALWAYS AS (to_tsvector('simple', search_tokens)) STORED,
  UNIQUE (document_id, chunk_index)
);
CREATE INDEX chunks_search_tsv_idx ON chunks USING gin (search_tsv);
CREATE INDEX chunks_office_idx ON chunks (office_id);

-- One row per (chunk, embedder). Each embedder has its own dimension, so each gets a partial
-- HNSW index over a dimension cast; vector queries must repeat the same cast and predicate.
CREATE TABLE chunk_embeddings (
  chunk_id  uuid NOT NULL REFERENCES chunks (id) ON DELETE CASCADE,
  embedder  text NOT NULL,
  embedding vector NOT NULL,
  PRIMARY KEY (chunk_id, embedder)
);
CREATE INDEX chunk_embeddings_e5_small_hnsw_idx ON chunk_embeddings
  USING hnsw ((embedding::vector(384)) vector_cosine_ops) WHERE embedder = 'e5-small';
CREATE INDEX chunk_embeddings_bge_m3_hnsw_idx ON chunk_embeddings
  USING hnsw ((embedding::vector(1024)) vector_cosine_ops) WHERE embedder = 'bge-m3';

-- Transcripts are redacted in memory before they are written here.
CREATE TABLE chats (
  id          text PRIMARY KEY,
  office_id   text NOT NULL REFERENCES offices (id) ON DELETE CASCADE,
  channel     text NOT NULL CHECK (channel IN ('line', 'email', 'phone_note')),
  started_at  timestamptz NOT NULL,
  transcript  jsonb NOT NULL,
  redactions  jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE qa_candidates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id     text NOT NULL UNIQUE REFERENCES chats (id) ON DELETE CASCADE,
  office_id   text NOT NULL REFERENCES offices (id) ON DELETE CASCADE,
  question    text NOT NULL,
  answer      text NOT NULL,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note text,
  reviewed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX qa_candidates_status_created_idx ON qa_candidates (status, created_at DESC);

-- question is the redacted question; the raw question is never stored.
CREATE TABLE query_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_hash  text NOT NULL,
  office_id     text REFERENCES offices (id) ON DELETE SET NULL,
  question      text NOT NULL,
  status        text NOT NULL CHECK (status IN ('answered', 'not_found')),
  answer        text NOT NULL,
  sources       jsonb NOT NULL,
  redactions    jsonb NOT NULL DEFAULT '[]',
  cached        boolean NOT NULL,
  model         text NOT NULL,
  input_tokens  integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_usd      numeric(12, 6) NOT NULL DEFAULT 0,
  latency_ms    integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX query_logs_created_at_idx ON query_logs (created_at DESC);

CREATE TABLE feedback (
  query_log_id uuid PRIMARY KEY REFERENCES query_logs (id) ON DELETE CASCADE,
  rating       smallint NOT NULL CHECK (rating IN (1, -1)),
  comment      text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- day is the Asia/Bangkok calendar date. visitor_hash 'site' holds the whole-site counter.
CREATE TABLE usage_daily (
  day          date NOT NULL,
  visitor_hash text NOT NULL,
  count        integer NOT NULL CHECK (count >= 0),
  PRIMARY KEY (day, visitor_hash)
);

CREATE TABLE answer_cache (
  cache_key     text PRIMARY KEY,
  response      jsonb NOT NULL,
  index_version integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app_state (
  key   text PRIMARY KEY,
  value text NOT NULL
);
INSERT INTO app_state (key, value) VALUES ('index_version', '1');

CREATE TABLE eval_runs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label          text NOT NULL,
  embedder       text NOT NULL,
  search_mode    text NOT NULL CHECK (search_mode IN ('hybrid', 'vector', 'keyword')),
  answer_model   text,
  question_count integer NOT NULL,
  metrics        jsonb NOT NULL,
  items          jsonb NOT NULL,
  duration_ms    integer NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX eval_runs_created_at_idx ON eval_runs (created_at DESC);

-- Single row, replaced by every seed run.
CREATE TABLE pii_report (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),
  report     jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
