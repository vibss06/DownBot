# DownBot Backend API

JavaScript ESM backend built with Express 5, Mongoose 8, JWT, bcrypt, LangChain, Cohere/Groq, Pinecone, Tavily MCP, OpenClaw, and n8n.

## Backend Architecture

```text
backend/src/
├── app.js           # Express setup (trust proxy = 1, 16kb body limit, cookie-parser, morgan, routes, error handlers)
├── server.js        # MongoDB connection, HTTP server on PORT (default 5001), graceful SIGINT/SIGTERM shutdown
├── config/
│   ├── db.js        # Mongoose connectDB / disconnectDB
│   └── env.js       # Startup environment variable validation & frozen config
├── routes/          # /api/v1/auth, /api/v1/conversation, /api/v1/knowledge
├── controller/      # Request orchestration, SSE streaming, LangGraph agent + lazy Tavily MCP
├── DAO/             # Mongoose data access (user, conversation, message, document, context)
├── models/          # Mongoose schemas & indexes
├── middleware/      # auth, validate, upload, notFound, error
├── validators/      # express-validator chains
├── services/        # ai/, rag/, research/, n8n/
├── types/           # Shared JSDoc contracts
└── utils/           # AppError, apiResponse, asyncHandler, jwt
```

## API Structure & Endpoints

All routes are mounted under `/api/v1` in [src/routes/index.routes.js](./src/routes/index.routes.js). Responses use the shared `{ success, message, data }` / `{ success: false, message, errors }` envelope.

### Auth (`/api/v1/auth`, `Cache-Control: no-store`)
- `POST /api/v1/auth/register` — Rate-limited (`credentialsLimiter`), validates input, hashes password (bcrypt), sets `refreshToken` cookie, returns `{ user, accessToken }`.
- `POST /api/v1/auth/login` — Rate-limited (`credentialsLimiter`), constant-time invalid credential handling (`401`), rotates refresh session, returns `{ user, accessToken }`.
- `POST /api/v1/auth/refresh` — Reads `refreshToken` cookie, performs atomic compare-and-swap rotation, sets new cookie, returns `{ user, accessToken }`.
- `POST /api/v1/auth/logout` — Clears `refreshToken` cookie and revokes stored token.
- `GET /api/v1/auth/me` — Protected (`requireAuth`), returns `{ user }`.

### Conversation (`/api/v1/conversation`, all protected by `requireAuth`)
- `POST /api/v1/conversation` — Validates message, streams assistant response via SSE (`text/event-stream`), persists user/assistant messages and conversation title.
- `GET /api/v1/conversation` — Lists conversations owned by the authenticated user.
- `GET /api/v1/conversation/messages/:conversationId` — Lists chronological messages for an owned conversation.
- `POST /api/v1/conversation/:conversationId/report` — Delivers the latest completed assistant report via n8n (`recipientMode`: `registered` or `custom`).

### Knowledge Hub (`/api/v1/knowledge`, all protected by `requireAuth`)
- `POST /api/v1/knowledge/upload` — Uploads a PDF (`uploadPdf`), extracts/chunks text, embeds via Cohere, upserts vectors into Pinecone, and persists `Document` metadata.
- `GET /api/v1/knowledge` — Lists documents owned by the authenticated user.
- `POST /api/v1/knowledge/search` — Searches the authenticated user's indexed PDF chunks in Pinecone.
- `DELETE /api/v1/knowledge/:documentId` — Deletes an owned document and its Pinecone vectors.

## Authentication Flow

1. **Access Tokens:** HS256 JWTs (`15m` expiry, `issuer: 'downbot'`, `audience: 'downbot:access'`, unique `jwtid`), sent via `Authorization: Bearer <token>`.
2. **Refresh Tokens:** HS256 JWTs (`7d` expiry, `audience: 'downbot:refresh'`), stored in an `HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth` cookie (`Secure` in production) and hashed/persisted on the `User` record for single-session atomic rotation.
3. **Middleware Verification:** `requireAuth` validates the Bearer token with `verifyAccessToken`, loads the user via `findUserById(payload.id)`, and rejects missing/deleted accounts with `401`.

## Database Models

- **User** (`users`): `name`, `email` (unique, lowercase), `password` (`select: false`), `refreshToken` (`select: false`), timestamps.
- **Conversation** (`conversations`): `user` (`ref: 'User'`), `title` (default `'New conversation'`), `lastMessage`, `createdAt`, `lastUpdate`.
- **Message** (`messages`): `role` (`'user' | 'assistant' | 'tool'`), `content`, `conversation` (`ref: 'Conversation'`), `createdAt`.
- **Document** (`documents`): `user` (`ref: 'User'`), `filename`, `originalName`, `mimeType`, `size`, `pageCount`, `chunkCount`, `status` (`'processing' | 'ready' | 'failed'`), `errorMessage`, `pineconeNamespace`, timestamps.
- **Context** (`contexts`): `user` (`ref: 'User'`), `context`, timestamps.

## Middleware

- `auth.middleware.js` (`requireAuth`) — Bearer JWT verification and user lookup.
- `validate.middleware.js` (`validate`, `validateLogin`) — Enforces `express-validator` results (`422` for validation, `401` for login normalization).
- `upload.middleware.js` (`uploadPdf`) — Multer PDF upload handling.
- `notFound.middleware.js` (`notFound`) — `404` JSON envelope for unknown routes.
- `error.middleware.js` (`errorHandler`) — Centralized error mapping (`AppError`, Mongoose `11000`/`CastError`, JWT errors, malformed/oversized JSON).

## AI & External Service Integrations

- **LLM (`services/ai/main.service.js`, `ai-tittle.service.js`):** Chat responses use `ChatOpenAI` configured against Cohere's compatibility endpoint (`command-a-plus-05-2026`, with `ChatGroq` commented out); conversation title generation uses `ChatGroq` (`qwen/qwen3.8-27b`) via `GROQ_API_KEY`.
- **Agent Tools (`controller/conversation.controller.js`):**
  - `getUserContext` / `setUserContext` (`services/ai/memory.tool.js`)
  - `searchKnowledgeBase` (`services/ai/knowledge.tool.js`)
  - `openClawResearch` (`services/ai/openclaw.tool.js`, `services/research/openclaw.service.js`) — **Local-only:** strictly restricted to loopback (`127.0.0.1`/`localhost`) on port `18789`; not available in hosted production unless running on the same host loopback.
  - Tavily MCP (`@langchain/mcp-adapters`) — Lazy-initialized and cached on first chat request via `getMcpTools()`, falling back to `[]` if unavailable.
- **RAG (`services/rag/`):** `pdf.service.js` (`pdf-parse`), `embedding.service.js` (Cohere), `pinecone.service.js` (Pinecone).
- **Report Delivery (`services/n8n/report.service.js`):** Posts completed reports to `N8N_WEBHOOK_URL` without retrying on failure/timeout (defaults to `http://localhost:5678/...` locally; requires a hosted `https://` n8n webhook URL in production).

## Environment Variable Names

- Required: `MONGODB_URI`, `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`, `GROQ_API_KEY`
- Optional / Feature-specific: `NODE_ENV`, `PORT`, `COHERE_API_KEY`, `COHERE_EMBED_MODEL`, `PINECONE_API_KEY`, `PINECONE_INDEX`, `TAVILY_URL`, `TAVILY_API_KEY`, `OPENCLAW_GATEWAY_URL`, `OPENCLAW_GATEWAY_TOKEN`, `OPENCLAW_AGENT_ID`, `OPENCLAW_TIMEOUT_MS`, `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, `N8N_TIMEOUT_MS`

## Local Development & Testing

```sh
# From repository root:
npm install
cp backend/.env.example backend/.env
npm run dev -w backend    # Watch mode with --env-file=.env
npm start -w backend      # Production start
npm test -w backend       # Runs 38 tests via node --test --test-concurrency=1
```

Backend tests use `mongodb-memory-server` and mocked external services so no live external API calls are made.
