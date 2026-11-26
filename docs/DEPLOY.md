# Deploy

One small VPS runs everything with Docker Compose: Postgres + pgvector, the API, and Caddy (static web +
reverse proxy + automatic HTTPS). The web and the API share one origin, so no CORS is needed.

## Size

| | minimum | why |
|---|---|---|
| CPU | 2 vCPU | local embedding of each question (bge-m3, ~0.1–0.3 s) |
| RAM | 2 GB (4 GB comfortable) | bge-m3 q8 needs ~0.6 GB in the API process; Postgres is small |
| Disk | 10 GB | images (~1.5 GB incl. baked models) + database |

## First deploy

```bash
# on the VPS, with Docker + the compose plugin installed
git clone <this repo> cs-demo && cd cs-demo
cp deploy/.env.example .env        # then edit: domain, passwords, tokens, API key
# point the domain's DNS A record to the VPS before starting (Caddy requests the certificate)
docker compose up -d --build
docker compose exec server node dist/seed.js     # load data/ → redact → summarize chats → index
docker compose exec server node dist/eval.js     # optional: store an eval run for the eval page
docker compose exec server node dist/warm-cache.js   # with an API key: pre-answer the suggested questions
```

The server container runs migrations on every start. Seeding is idempotent: running it again only
re-indexes what changed. Chat import is keyed by chat id, so a re-seed never re-summarizes chats that
are already imported; to rebuild the Q&A candidates (for example after adding an API key), seed into an
empty database. With `ANTHROPIC_API_KEY` set, the seed summarizes the 150 demo chats with
Claude Haiku 5.5 (well under $0.10); without it, a heuristic summarizer is used.

## Secrets (`.env` at the repository root)

| var | notes |
|---|---|
| `SITE_ADDRESS` | public domain, e.g. `cs-demo.example.com` |
| `POSTGRES_PASSWORD` | database password (the database is not exposed outside the compose network) |
| `ADMIN_TOKEN` | bearer token for approve/reject in the review queue; 16+ random characters |
| `IP_HASH_SALT` | salt for visitor ids; 16+ random characters |
| `ANTHROPIC_API_KEY` | empty → the offline `extractive` answer mode |
| `MONTHLY_BUDGET_USD` | LLM spend cap per Bangkok month (default 10), also split into a daily slice |

Generate random values with `openssl rand -hex 24`.

## Operations

```bash
docker compose logs -f server                    # API logs (pino JSON; questions are logged redacted only)
docker compose pull && docker compose up -d --build   # update after git pull
docker compose exec db pg_dump -U postgres cs > backup.sql
```

## Hosting the web elsewhere (optional)

The web is a static build (`npm --prefix web run build` → `web/dist`) that calls the API at the relative
path `/api`. To serve it from a static host, add a proxy rewrite on that host from `/api/*` to the API's
domain (Vercel `rewrites`, Netlify `_redirects` with status 200, Cloudflare Pages Functions). Because the
browser still sees one origin, `CORS_ORIGIN` stays unset.

**Visitor identity behind a CDN or proxy.** Caddy replaces `X-Forwarded-For` with the address that
connected to it. If a CDN or the static host's proxy sits in front of Caddy, every visitor would look
like the CDN's egress IP and share one daily quota. In that setup, add a global options block at the top
of `deploy/Caddyfile` so Caddy trusts the CDN and reads the client IP from its header:

```
{
	servers {
		trusted_proxies static <the CDN's published IP ranges>
		client_ip_headers CF-Connecting-IP X-Forwarded-For
	}
}
```

Use the header your CDN actually sets. Never trust a header from addresses you do not control.
