# AI Usage Log

This log documents AI-assisted development, testing, and deployment activities for the **DownBot** project, verified against the repository source code, configuration files, Git history, automated test suites, and developer confirmations.

## AI Tools Used

- **Google Stitch:** Initial UI design and layout references.
- **Antigravity:** Code generation, implementation, debugging, code modifications, and development assistance.
- **ChatGPT:** Architecture planning, debugging, code explanations, problem-solving, and development guidance.
- **Claude:** Development assistance and problem-solving.
- **Gemini:** Not used.

No other AI tools were used during development.

## Activity Log

| Activity | AI Tool | AI Contribution | Human Verification / Status |
| --- | --- | --- | --- |
| Initial UI design & layout reference | Google Stitch | Provided the initial visual design reference (off-white canvas, sage editorial panel, forest-green controls, stacked-card artwork, and split layout; referenced in initial commit `87dd9dc:README.md`) | Completed |
| Backend boilerplate adaptation | Needs confirmation (origin in `87dd9dc:README.md`) | Initial commit `87dd9dc:README.md` documents adapting the `backend-boilerplate` skill to JavaScript ESM with JSDoc contracts; the specific AI tool used for that initial adaptation is not recorded in Git history | Needs confirmation |
| Frontend UI development | Antigravity, ChatGPT, Claude | Assisted with React 19, Vite 7, Redux Toolkit, React Router 8, and Tailwind CSS v4 implementation across `auth`, `conversation`, and `knowledge` (`API/`, `State/`, `Hooks/`, `UI/`), Markdown/GFM rendering, and report delivery modal | Implemented and verified |
| Backend development & API implementation | Antigravity, ChatGPT, Claude | Assisted with Express 5 ESM architecture (`backend/src/app.js`, `server.js`, `routes/`, `controller/`, `validators/`, `utils/`) for `/api/v1/auth`, `/api/v1/conversation`, and `/api/v1/knowledge`, `express-validator` rules, centralized error handling, and JSDoc contracts | Implemented and verified |
| Authentication & authorization | Antigravity, ChatGPT, Claude | Assisted with JWT access tokens (`15m`), rotating `HttpOnly` `SameSite=Strict` refresh cookies (`7d`), `bcryptjs` hashing, `credentialsLimiter` rate limiting, and `requireAuth` middleware (`auth.middleware.js`) | Implemented and verified |
| Database integration | Antigravity, ChatGPT, Claude | Assisted with Mongoose 8 schemas (`User`, `Conversation`, `Message`, `Document`, `Context`) and DAO layer (`backend/src/DAO/`) wired to MongoDB via `backend/src/config/db.js` | Implemented and verified |
| AI chatbot & agent implementation | Antigravity, ChatGPT, Claude | Assisted with LangChain `createAgent` SSE streaming chat (`conversation.controller.js`), Cohere compatibility LLM (`main.service.js`), Groq title generation (`ai-tittle.service.js`), and persistent user memory tools (`memory.tool.js`) | Implemented and verified |
| Pinecone & RAG integration (Knowledge Hub) | Antigravity, ChatGPT, Claude | Assisted with PDF upload (`multer`, `pdf-parse`), text chunking, Cohere embeddings (`embedding.service.js`), user-scoped Pinecone vector indexing and cleanup (`pinecone.service.js`), and `searchKnowledgeBase` tool (`knowledge.tool.js`, commit `44c1e30`) | Implemented and verified |
| Tavily MCP integration | Antigravity | Moved `MCPAdapter` construction and `listTools()` into lazy `getMcpTools()` in `conversation.controller.js` with caching, request deduplication, and empty-list fallback (commit `66bfc54`) | Implemented and verified |
| Research assistant & OpenClaw integration | Antigravity, ChatGPT, Claude | Assisted with deep browser-based research via local OpenClaw Gateway (`openclaw.service.js`, `openclaw.tool.js`, commit `33e023d`), restricted to loopback `127.0.0.1`/`localhost` port `18789` | Implemented and verified (local-only loopback integration) |
| n8n workflow & report automation | Antigravity, ChatGPT, Claude | Assisted with one-click research report delivery (`report.service.js`, `POST /api/v1/conversation/:conversationId/report`, `SendReportModal.jsx`, commit `6ed155d`) to registered or custom email via n8n webhook without duplicate-inducing retries | Implemented and verified |
| Bug fixing & debugging | Antigravity, ChatGPT, Claude | Fixed `requireAuth` user lookup, OpenClaw `/v1/responses` input array format, `timeoutHandle.unref?.()` CI test cancellations (`66bfc54`, `27129d0`), trailing-slash API calls (`84ed5a6`, `b659050`, `0a21957`), SPA refresh fallback (`5d09e73`), and `trust proxy` (`3579a11`) | Completed |
| Automated testing | Antigravity, ChatGPT, Claude | Assisted with backend tests (7 files, 38 tests via `node --test`, Supertest, `mongodb-memory-server`) and frontend tests (4 files, 21 tests via Vitest, React Testing Library, `axios-mock-adapter`) | Verified (`npm run lint` passing; frontend 21/21 passing; backend 37/38 passing with 1 assertion mismatch in `openclaw.tool.test.js`) |
| Dockerization (local/containerized deployment) | Antigravity | Created multi-stage `frontend/Dockerfile`, `backend/Dockerfile`, `frontend/nginx.conf` (`/api` proxy + SPA fallback), `docker-compose.yml`, and `.dockerignore` (commit `c15d630`) | Completed (locally verified `docker compose up -d --build` and container health checks; separate from Vercel/Render cloud deployment) |
| GitHub Actions CI/CD | Antigravity | Created `.github/workflows/ci.yml` for `npm ci`, `npm run lint`, backend/frontend tests, Vite build, and Docker image builds using dummy CI env vars (commit `c15d630`) | Implemented (workflow committed and YAML validated; remote GitHub Actions run status: Needs confirmation) |
| Frontend cloud deployment (Vercel) | Antigravity, ChatGPT, Claude | Configured `vercel.json` with `/api/:path*` rewrite to Render backend and `/(.*)` SPA fallback to `/index.html` (`5b665e0`, `5d09e73`) | Completed |
| Backend cloud deployment (Render) | Antigravity, ChatGPT, Claude | Configured Express `app.set('trust proxy', 1)` in `backend/src/app.js` for Render proxy IP handling (`3579a11`) | Completed |
| Cloud database setup (MongoDB Atlas) | Antigravity, ChatGPT, Claude | Configured MongoDB Atlas cloud database integration for persistent application collections | Completed |
| Environment variables & CORS / proxy communication | Antigravity, ChatGPT, Claude | Documented required environment variable names in `README.md` and `backend/README.md` (no secrets exposed); configured Vercel and Render environment variables and frontend-backend communication (CORS / same-origin `/api/:path*` rewrite) | Implemented and verified |
| Production feature testing | Human-led verification | — | Tested successfully on the live deployed website; all production features verified by the developer |
| Documentation updates | Antigravity | Updated `README.md`, `backend/README.md`, and finalized `AI_USAGE_LOG.md` to reflect the verified codebase, deployment architecture, and AI usage audit | Completed |
