# DownBot

DownBot is a full-stack, multi-model AI chat and research assistant built with React, Express, MongoDB, LangChain, Cohere/Groq, Pinecone, Tavily MCP, OpenClaw, and n8n.

## Features

- **Authentication & Sessions:** Registration, login, rotating HTTP-only refresh cookies (`7d`), in-memory access JWTs (`15m`), protected routes, and logout.
- **Streaming AI Chat:** Server-Sent Events (SSE) chat with persistent conversation history, auto-generated conversation titles, and GitHub-flavored Markdown rendering.
- **Knowledge Hub (RAG):** PDF upload, text extraction/chunking, Cohere embeddings, Pinecone vector indexing (scoped per user), document listing, and deletion.
- **Agent Tools:**
  - Long-term user memory (`getUserContext` / `setUserContext`) stored in MongoDB.
  - Private Knowledge Hub retrieval (`searchKnowledgeBase`).
  - External web research via lazy-initialized Tavily MCP (`@langchain/mcp-adapters`).
  - Deep browser-based web research via local OpenClaw Gateway (`openClawResearch`).
- **Research Report Delivery:** One-click delivery of the latest completed assistant response to a registered or custom email via an n8n webhook.

## Technology Stack

- **Frontend:** React 19, Vite 7, Redux Toolkit, React Router 8, Tailwind CSS v4, Axios, `react-markdown`, `remark-gfm`, Lucide icons.
- **Backend:** Node.js 22+ (ESM), Express 5, Mongoose 8, `jsonwebtoken`, `bcryptjs`, `express-validator`, `express-rate-limit`, `multer`, `pdf-parse`.
- **AI & Data:** LangChain, `@langchain/openai` (Cohere compatibility API), `@langchain/groq`, `@langchain/cohere`, `@langchain/mcp-adapters`, Pinecone, MongoDB / MongoDB Atlas.
- **Testing & Quality:** Node built-in test runner (`node --test`), Supertest, `mongodb-memory-server`, Vitest, React Testing Library, `axios-mock-adapter`, ESLint 9.
- **Containers & Deployment:** Docker, Docker Compose, Nginx, GitHub Actions, Vercel (frontend + `/api/*` rewrite), Render (backend).

## System Architecture

```text
Browser (React SPA)
  ├─ Dev: Vite dev server (127.0.0.1:5173) ──proxy /api──▶ Express API (127.0.0.1:5001)
  ├─ Docker: Nginx (:80) ───────────────────proxy /api──▶ backend:5001
  └─ Prod: Vercel (vercel.json rewrite /api/:path*) ────▶ Render (Express API, trust proxy = 1)
                                                             ├─ MongoDB Atlas (users, conversations, messages, documents, contexts)
                                                             ├─ Cohere / Groq (LLM & embeddings)
                                                             ├─ Pinecone (PDF vector index)
                                                             ├─ Tavily MCP (lazy web search tools)
                                                             ├─ OpenClaw Gateway (loopback :18789)
                                                             └─ n8n Webhook (report delivery)
```

## Project Structure

```text
DownBot/
├── .github/workflows/ci.yml   # GitHub Actions CI (lint, tests, build, Docker builds)
├── .dockerignore
├── docker-compose.yml         # Orchestrates backend (:5001) and frontend (:80)
├── vercel.json                # Rewrites /api/:path* to Render backend
├── eslint.config.js
├── package.json               # npm workspaces: ["backend", "frontend"]
├── backend/
│   ├── Dockerfile             # node:22-alpine production image
│   ├── .env.example
│   ├── package.json
│   ├── README.md              # Detailed backend API & service documentation
│   ├── src/
│   │   ├── app.js             # Express app (trust proxy = 1, JSON 16kb limit, routes, error handler)
│   │   ├── server.js          # DB connection, HTTP server, graceful shutdown
│   │   ├── config/            # env.js (startup validation), db.js
│   │   ├── controller/        # auth, conversation, knowledge controllers
│   │   ├── DAO/               # user, conversation, message, document, context DAOs
│   │   ├── middleware/        # auth, error, notFound, upload, validate
│   │   ├── models/            # Mongoose schemas
│   │   ├── routes/            # /api/v1/auth, /api/v1/conversation, /api/v1/knowledge
│   │   ├── services/          # ai/, rag/, research/, n8n/
│   │   ├── types/             # JSDoc domain/response contracts
│   │   ├── utils/             # AppError, apiResponse, asyncHandler, jwt
│   │   └── validators/        # express-validator rules
│   └── test/                  # 7 backend test suites (38 tests)
└── frontend/
    ├── Dockerfile             # Multi-stage node:22-alpine build -> nginx:alpine
    ├── nginx.conf             # SPA fallback + /api proxy to backend:5001
    ├── vite.config.js         # Dev proxy (/api -> 127.0.0.1:5001) & Vitest config
    ├── package.json
    └── src/
        ├── app/               # routes.jsx, store.js, NotFoundPage.jsx
        └── features/
            ├── auth/          # API/, State/, Hooks/, UI/
            ├── conversation/  # API/, State/, Hooks/, UI/
            └── knowledge/     # API/, State/, Hooks/, UI/
```

Each frontend feature owns four layers (`API/`, `State/`, `Hooks/`, `UI/`): UI components never call Axios/fetch or dispatch Redux actions directly.

## Local Installation & Setup

Requirements: **Node.js >= 22.22.0** and **MongoDB** (local or MongoDB Atlas).

```sh
npm install
cp backend/.env.example backend/.env
```

Generate two distinct 32+ character secrets for `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET`:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Configure `backend/.env` with your MongoDB URI and API keys, then start both apps:

```sh
npm run dev
```

Open **http://127.0.0.1:5173** (API listens on **http://localhost:5001**). Keep the same hostname while testing because switching between `localhost` and `127.0.0.1` changes cookie scope.

## Environment Variables (Names Only)

Validated in [backend/src/config/env.js](./backend/src/config/env.js):

- **Required at startup:** `MONGODB_URI`, `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`, `GROQ_API_KEY`
- **Server:** `NODE_ENV`, `PORT` (default `5001`)
- **AI & RAG:** `COHERE_API_KEY`, `COHERE_EMBED_MODEL` (default `embed-v5.0-fast`), `PINECONE_API_KEY`, `PINECONE_INDEX`
- **Tavily MCP:** `TAVILY_URL`, `TAVILY_API_KEY`
- **OpenClaw:** `OPENCLAW_GATEWAY_URL`, `OPENCLAW_GATEWAY_TOKEN`, `OPENCLAW_AGENT_ID` (default `main`), `OPENCLAW_TIMEOUT_MS` (default `90000`)
- **n8n Report Delivery:** `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, `N8N_TIMEOUT_MS` (default `60000`)

## Development Commands

```sh
npm run dev      # Run backend (watch mode) and frontend concurrently
npm run build    # Build frontend production bundle (frontend/dist)
npm start        # Start backend in production mode
npm run lint     # Run ESLint across the repository
npm test         # Run backend and frontend test suites
```

## Testing Instructions

- **Backend (`npm test -w backend`):** Runs 38 tests across 7 files using `node --test --test-concurrency=1` and `mongodb-memory-server` (external AI/research/n8n calls are mocked or not invoked).
- **Frontend (`npm test -w frontend`):** Runs 21 tests across 4 files using Vitest, jsdom, React Testing Library, and `axios-mock-adapter`.

## Docker Setup

1. Ensure `backend/.env` is configured (when connecting to services on the host machine, use `host.docker.internal` instead of `localhost`).
2. Build and start the containers:
   ```sh
   docker compose up -d --build
   ```
3. Access the frontend at **http://localhost** (Nginx on port `80` serves `frontend/dist` and proxies `/api` to `backend:5001`).

## Production Deployment Overview

- **Frontend (Vercel):** Serves the Vite production build and rewrites `/api/:path*` to `https://downbot-backend-os9r.onrender.com/api/:path*` via [vercel.json](./vercel.json), keeping browser requests same-origin without CORS.
- **Backend (Render):** Runs Express with `app.set('trust proxy', 1)` in [backend/src/app.js](./backend/src/app.js) so `express-rate-limit` reads client IPs accurately behind Render's proxy.
- **CI (GitHub Actions):** [.github/workflows/ci.yml](./.github/workflows/ci.yml) runs on pushes and PRs to `main` (`npm ci`, `npm run lint`, `npm test -w backend`, `npm test -w frontend`, `npm run build`, and Docker image builds for both services).

## Known Limitations

- `knowledge.api.js` `list()` currently calls `request('/')` (`/api/v1/knowledge/`), which can trigger a trailing-slash redirect behind Vercel rewrites (recommended fix: `request('')`).
- Rate limiting (`credentialsLimiter`: 30 failed attempts per 15 minutes on `/register` and `/login`) uses an in-memory store; multi-instance deployments require a shared store.
- OpenClaw deep research validates loopback port `18789` only (`127.0.0.1` / `localhost`), making it a **local-only** integration unless an OpenClaw Gateway runs on the same host loopback in production.
- n8n report delivery defaults to `http://localhost:5678/webhook/research-report-delivery` for local development; in hosted production (Render), `N8N_WEBHOOK_URL` must point to a publicly reachable `http`/`https` n8n instance.
- Frontend Knowledge Hub (`features/knowledge/`) does not yet have automated Vitest unit/UI tests, and route-level HTTP tests for `conversation.routes.js` are not yet implemented.
- Theme follows OS `prefers-color-scheme` automatically via semantic CSS tokens in `frontend/src/styles.css`.

See [backend/README.md](./backend/README.md) for backend architecture and endpoint contracts.
