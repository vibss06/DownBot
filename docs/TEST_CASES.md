# DownBot Test Case Documentation

## 1. Project Overview

**DownBot** is a full-stack, multi-model AI chat and research assistant application built with a React 19 / Vite 7 frontend and a Node.js 22+ / Express 5 ESM backend. It provides:

- **Authentication & Session Management:** User registration, login, rotating `HttpOnly` refresh cookies (`7d`), in-memory access JWTs (`15m`), protected routes, and logout.
- **Streaming AI Chat & Conversations:** Server-Sent Events (SSE) chat powered by LangChain (`createAgent`), Cohere compatibility LLM (`command-a-plus-05-2026`), Groq title generation (`qwen/qwen3.8-27b`), persistent MongoDB conversation/message history, and long-term user memory tools (`getUserContext` / `setUserContext`).
- **Knowledge Hub (RAG):** PDF upload (`multer`, `pdf-parse`), text chunking, Cohere embeddings, user-scoped Pinecone vector indexing/deletion, and semantic retrieval (`searchKnowledgeBase`).
- **Research Assistant & External Integrations:**
  - **Tavily MCP:** Lazy-initialized web search tools via `@langchain/mcp-adapters`.
  - **OpenClaw:** Local loopback (`127.0.0.1` / `localhost` port `18789`) deep browser-based research via `openClawResearch`.
  - **n8n Report Delivery:** One-click delivery of the latest completed assistant response to a registered or custom email via an n8n webhook.

---

## 2. Testing Objectives

1. Verify that authentication, authorization, and session rotation protect user accounts and private resources without leaking credentials.
2. Validate AI chat streaming, conversation persistence, message retrieval, and graceful error handling.
3. Verify Knowledge Hub PDF upload validation, text extraction, Pinecone indexing, and strict per-user data isolation.
4. Validate Research Assistant queries (OpenClaw and Tavily MCP) and safe fallback behavior when external services are unavailable.
5. Verify n8n report delivery payloads, duplicate-submission prevention, and timeout/error handling (`502`, `503`, `504`).
6. Distinguish clearly between scenarios verified by existing automated tests and scenarios requiring manual execution.

---

## 3. Testing Scope

### In Scope
- **Authentication:** `/api/v1/auth` (`register`, `login`, `refresh`, `logout`, `me`) and frontend `/login`, `/register`, `/account` pages.
- **AI Chat & Conversations:** `/api/v1/conversation` (SSE streaming, conversation listing, message history) and `ChatPage`.
- **Document Upload & Processing (Knowledge Hub):** `/api/v1/knowledge` (`upload`, list, `search`, `DELETE`) and `KnowledgePage`.
- **Research Assistant & External Integrations:** `openClawResearch`, `getMcpTools` (Tavily MCP), and `POST /api/v1/conversation/:conversationId/report` (n8n webhook + `SendReportModal`).

### Out of Scope
- Live third-party LLM response quality/accuracy (Cohere, Groq, Tavily, OpenClaw, n8n are mocked in automated tests).
- Performance/load testing and multi-instance Redis rate-limiter clustering.
- Browser compatibility matrices beyond jsdom / standard modern browsers.

---

## 4. Testing Approach

- **Automated Backend Testing:** Node.js built-in test runner (`node --test --test-concurrency=1`), `supertest`, and `mongodb-memory-server` across 7 test files (`backend/test/*.test.js`), with external AI/Pinecone/OpenClaw/n8n calls mocked or stubbed.
- **Automated Frontend Testing:** Vitest (`vitest run`), jsdom, React Testing Library, and `axios-mock-adapter` across 4 test files (`frontend/src/**/*.test.{js,jsx}`).
- **Static Analysis & Build Checks (Non-Functional):** `npm run lint` (ESLint 9) and `npm run build` (Vite production bundle) are used to verify code quality and build integrity, separate from functional testing.
- **Manual Testing:** End-to-end verification of live UI flows, file upload edge cases, and live external integrations against the deployed or local environment. Scenarios not yet executed and verified in a documented test run are marked `NOT TESTED`.

---

## 5. Test Environment

| Component | Technology / Configuration |
| --- | --- |
| **Frontend** | React 19, Vite 7, Redux Toolkit, React Router 8, Tailwind CSS v4, Axios |
| **Backend** | Node.js 22+ (ESM), Express 5, Mongoose 8, `jsonwebtoken`, `bcryptjs`, `express-validator`, `multer`, `pdf-parse` |
| **Database** | MongoDB Atlas (production) / `mongodb-memory-server` (automated backend tests) |
| **Deployment** | Vercel (frontend + `/api/:path*` rewrite) and Render (Express backend with `trust proxy = 1`) |
| **Automated Test Tools** | `node --test`, Supertest, `mongodb-memory-server`, Vitest, React Testing Library, `axios-mock-adapter` |

---

## 6. Test Case Summary

| Status | Count | Test Case IDs |
| --- | --- | --- |
| **PASS** | 14 | TC-001, TC-002, TC-003, TC-004, TC-005, TC-006, TC-008, TC-009, TC-010, TC-011, TC-014, TC-018, TC-019, TC-020 |
| **FAIL** | 1 | TC-015 |
| **NOT TESTED** | 5 | TC-007, TC-012, TC-013, TC-016, TC-017 |
| **Total** | **20** | **TC-001 through TC-020** |

---

## 7. Detailed Test Cases

### Module A: Authentication

#### TC-001: User Registration with Valid Details
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-001 |
| **Module** | Authentication |
| **Test Scenario** | Register a new user account with valid name, email, and password |
| **Test Type** | Positive |
| **Priority** | High |
| **Preconditions** | Database is accessible; no existing user with the test email. |
| **Test Steps** | 1. Navigate to `/register` (or send `POST /api/v1/auth/register`).<br>2. Enter a valid `name` (2–50 chars), `email`, and `password` (≥ 8 chars, at least 1 letter and 1 number, ≤ 72 UTF-8 bytes).<br>3. Submit the registration form. |
| **Test Data** | `name: "Ada Lovelace"`, `email: "Ada@Example.com"`, `password: "SecurePass123"` |
| **Expected Result** | HTTP `201` returned with `{ success: true, data: { user, accessToken } }`; email is normalized to lowercase; password is stored hashed with bcrypt (never returned); `refreshToken` cookie is set as `HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth`; user is redirected to `/chat`. |
| **Actual Result** | Automated tests passed: `backend/test/auth.test.js` (`register hashes password, normalizes email, and sets a private refresh cookie`) and `frontend/src/features/auth/UI/auth.test.jsx` (`validates registration before making a request, then signs in without browser token storage`). |
| **Status** | PASS |

---

#### TC-002: Registration with Invalid, Boundary, or Duplicate Details
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-002 |
| **Module** | Authentication |
| **Test Scenario** | Reject invalid registration fields, >72-byte password boundary, and duplicate email registration |
| **Test Type** | Negative / Boundary |
| **Priority** | High |
| **Preconditions** | A user account with `ada@example.com` already exists for the duplicate check. |
| **Test Steps** | 1. Submit `POST /api/v1/auth/register` with an invalid email format or short password (< 8 chars).<br>2. Submit registration with a password exceeding 72 UTF-8 bytes.<br>3. Submit registration using an already-registered email address. |
| **Test Data** | Invalid: `password: "short"`; Boundary: 73-byte password string; Duplicate: `email: "ada@example.com"` |
| **Expected Result** | Invalid/boundary inputs return HTTP `422` with field-level validation errors (`errors` array); duplicate email returns HTTP `409` without creating a second user. |
| **Actual Result** | Automated tests passed: `backend/test/auth.test.js` (`registration rejects invalid fields, bcrypt truncation, and duplicate accounts`) and `frontend/src/features/auth/UI/auth.test.jsx` (`shows server field errors and re-enables submission after failure`). |
| **Status** | PASS |

---

#### TC-003: Login with Valid and Invalid Credentials
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-003 |
| **Module** | Authentication |
| **Test Scenario** | Authenticate with valid credentials and verify generic error handling for incorrect credentials |
| **Test Type** | Positive / Negative |
| **Priority** | High |
| **Preconditions** | A registered user account exists in the database. |
| **Test Steps** | 1. Submit `POST /api/v1/auth/login` with valid `email` and `password`.<br>2. Submit `POST /api/v1/auth/login` with a wrong password.<br>3. Submit `POST /api/v1/auth/login` with a non-existent email. |
| **Test Data** | Valid: registered email + password; Invalid: registered email + `"WrongPass1"` or unknown email |
| **Expected Result** | Valid login returns HTTP `200` with `{ user, accessToken }` (no `password` or `refreshToken` in JSON) and sets the `refreshToken` cookie. Both wrong-password and unknown-email attempts return identical HTTP `401` responses without leaking account existence. |
| **Actual Result** | Automated test passed: `backend/test/auth.test.js` (`login and me return only public user data; all invalid credentials look identical`). |
| **Status** | PASS |

---

#### TC-004: Accessing Protected Routes Without Valid Authentication
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-004 |
| **Module** | Authentication |
| **Test Scenario** | Block unauthenticated, forged, expired, or wrong-purpose tokens on protected endpoints and pages |
| **Test Type** | Negative |
| **Priority** | High |
| **Preconditions** | User is not signed in or holds an invalid/expired/refresh-typed token. |
| **Test Steps** | 1. Send `GET /api/v1/auth/me` without an `Authorization` header.<br>2. Send `GET /api/v1/auth/me` with a forged, expired, or `refresh`-audience JWT.<br>3. In the browser, navigate directly to `/chat`, `/knowledge`, or `/account` while unauthenticated. |
| **Test Data** | Missing header; forged Bearer token; expired Bearer token |
| **Expected Result** | Backend `requireAuth` middleware rejects all unauthenticated/invalid requests with HTTP `401`. Frontend `ProtectedRoute` redirects unauthenticated users to `/login`. |
| **Actual Result** | Automated tests passed: `backend/test/auth.test.js` (`protected profile rejects absent, forged, expired, and wrong-purpose tokens`) and `frontend/src/features/auth/UI/auth.test.jsx` (`redirects protected pages to login and supports password visibility`). |
| **Status** | PASS |

---

#### TC-005: Refresh Token Rotation, Replay Protection, and Logout
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-005 |
| **Module** | Authentication |
| **Test Scenario** | Rotate refresh tokens atomically, block token replay, and revoke session on logout |
| **Test Type** | Integration / Negative |
| **Priority** | High |
| **Preconditions** | User is logged in and holds a valid `refreshToken` cookie. |
| **Test Steps** | 1. Call `POST /api/v1/auth/refresh` with the active cookie.<br>2. Replay the old `refreshToken` cookie on `POST /api/v1/auth/refresh`.<br>3. Call `POST /api/v1/auth/logout` with the current cookie, then attempt `POST /api/v1/auth/refresh` again. |
| **Test Data** | Active `refreshToken` `HttpOnly` cookie |
| **Expected Result** | Step 1 returns HTTP `200` with a new `accessToken` and rotated `refreshToken` cookie. Step 2 rejects the replayed token with HTTP `401`. Step 3 clears the cookie (`Path=/api/v1/auth`), revokes the stored token, and subsequent refresh fails with HTTP `401`. |
| **Actual Result** | Automated tests passed: `backend/test/auth.test.js` (`refresh rotates unique tokens even within one second and rejects replay`, `only one concurrent rotation may consume a refresh token`, `logout revokes the stored token and clears the cookie on the original path`). |
| **Status** | PASS |

---

### Module B: AI Chat and Conversations

#### TC-006: Send Valid Message and Stream AI Response
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-006 |
| **Module** | AI Chat & Conversations |
| **Test Scenario** | Send a valid prompt and receive a streamed assistant response persisted to MongoDB |
| **Test Type** | Positive / Integration |
| **Priority** | High |
| **Preconditions** | User is authenticated and on `/chat` (or holds a valid Bearer access token). |
| **Test Steps** | 1. Enter a non-empty prompt in the chat composer and submit (`POST /api/v1/conversation` with `{ content }`).<br>2. Observe SSE stream events (`text/event-stream`).<br>3. Verify the completed assistant message is committed to the thread and conversation list. |
| **Test Data** | `{ "content": "Summarize key points of RAG architectures." }` |
| **Expected Result** | Stream chunks update the active assistant message incrementally; upon completion, both user and assistant messages are persisted in `Message` and linked to a `Conversation` with an auto-generated title. |
| **Actual Result** | Automated tests passed (mocked SSE/LLM): `frontend/src/features/conversation/UI/chat.test.jsx` (`streams a new conversation into aiLatestMessage, then commits it to messages`), `backend/test/conversation.dao.test.js`, and `backend/test/message.dao.test.js`. Live end-to-end LLM streaming is not executed in automated tests. |
| **Status** | PASS |

---

#### TC-007: Reject Empty or Whitespace-Only Chat Message
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-007 |
| **Module** | AI Chat & Conversations |
| **Test Scenario** | Prevent submission and reject empty or whitespace-only message payloads |
| **Test Type** | Negative / Boundary |
| **Priority** | Medium |
| **Preconditions** | User is authenticated. |
| **Test Steps** | 1. Send `POST /api/v1/conversation` with `{ "content": "   " }` or `{ "content": "" }`.<br>2. Observe HTTP status and validation error response. |
| **Test Data** | `{ "content": "   " }` |
| **Expected Result** | `sendMessageValidator` rejects the request with HTTP `422` and error message `"Message content cannot be empty"`; no conversation or message document is created. |
| **Actual Result** | Not Executed (validator rule verified in `backend/src/validators/conversation.validator.js`, but no automated test currently exercises `POST /api/v1/conversation` validation). |
| **Status** | NOT TESTED |

---

#### TC-008: Retrieve User Conversation List
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-008 |
| **Module** | AI Chat & Conversations |
| **Test Scenario** | Fetch conversations belonging only to the authenticated user, ordered newest first |
| **Test Type** | Positive |
| **Priority** | Medium |
| **Preconditions** | Authenticated user has one or more existing conversations; another user also has conversations. |
| **Test Steps** | 1. Call `GET /api/v1/conversation` with the user's Bearer token (or open `/chat`).<br>2. Inspect the returned conversation list in the sidebar/response. |
| **Test Data** | Authenticated user Bearer token |
| **Expected Result** | HTTP `200` returned with only the authenticated user's conversations, ordered newest first; conversations belonging to other users are excluded. |
| **Actual Result** | Automated tests passed: `backend/test/conversation.dao.test.js` (`finds conversations only for their owner`) and `frontend/src/features/conversation/UI/chat.test.jsx` (`lists conversations newest first and lazily loads messages for the selected one`). |
| **Status** | PASS |

---

#### TC-009: Retrieve Messages for a Specific Conversation
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-009 |
| **Module** | AI Chat & Conversations |
| **Test Scenario** | Load chronological message history for an owned conversation |
| **Test Type** | Positive |
| **Priority** | Medium |
| **Preconditions** | A conversation with multiple user/assistant messages exists for the authenticated user. |
| **Test Steps** | 1. Select a conversation in the sidebar or call `GET /api/v1/conversation/messages/:conversationId`.<br>2. Verify message order and ownership isolation. |
| **Test Data** | Valid `conversationId` owned by the user |
| **Expected Result** | HTTP `200` with `{ messages }` containing only messages for the requested conversation in chronological order. |
| **Actual Result** | Automated tests passed: `backend/test/message.dao.test.js` (`loads only the requested conversation in chronological order`) and `frontend/src/features/conversation/UI/chat.test.jsx` (`lists conversations newest first and lazily loads messages for the selected one`). |
| **Status** | PASS |

---

#### TC-010: Handle AI Stream / Service Failure Gracefully
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-010 |
| **Module** | AI Chat & Conversations |
| **Test Scenario** | Display actionable error feedback in place when the AI stream fails |
| **Test Type** | Negative |
| **Priority** | High |
| **Preconditions** | User is authenticated on `/chat`; backend stream returns an error or disconnects unexpectedly. |
| **Test Steps** | 1. Submit a chat message while the streaming endpoint returns an error response.<br>2. Observe the chat UI error banner and session state. |
| **Test Data** | Prompt submitted during simulated stream failure |
| **Expected Result** | The error message is displayed in place in the chat UI without crashing the page or clearing the user's authentication session. |
| **Actual Result** | Automated test passed: `frontend/src/features/conversation/UI/chat.test.jsx` (`shows stream failures in place and clears all conversation state on sign out`). |
| **Status** | PASS |

---

### Module C: Document Upload and Processing (Knowledge Hub RAG)

#### TC-011: Upload Valid PDF Document and Index in Pinecone
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-011 |
| **Module** | Knowledge Hub (RAG) |
| **Test Scenario** | Upload a valid PDF, extract text/chunks, generate Cohere embeddings, and store vectors in Pinecone |
| **Test Type** | Positive / Integration |
| **Priority** | High |
| **Preconditions** | User is authenticated; valid `.pdf` file ≤ 10 MB; Cohere and Pinecone services configured (or mocked in test). |
| **Test Steps** | 1. Navigate to `/knowledge` and select a valid `.pdf` file (or send `POST /api/v1/knowledge/upload` with `multipart/form-data` field `file`).<br>2. Wait for PDF parsing, chunking, embedding, and Pinecone upsert to complete. |
| **Test Data** | Valid PDF file (`sample.pdf`, `application/pdf`, size < 10 MB) |
| **Expected Result** | HTTP `201` (or `200`) with `Document` metadata persisted with `status: 'ready'`, non-zero `pageCount` and `chunkCount`, and user-scoped `pineconeNamespace`. |
| **Actual Result** | Automated tests passed: `backend/test/knowledge.integration.test.js` (`1. PDF extraction extracts text and builds chunk metadata` and `2. Knowledge upload succeeds and persists ready document metadata`). |
| **Status** | PASS |

---

#### TC-012: Reject Unsupported File Type on Upload
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-012 |
| **Module** | Knowledge Hub (RAG) |
| **Test Scenario** | Reject non-PDF files (e.g., `.txt`, `.docx`, `.png`) during Knowledge Hub upload |
| **Test Type** | Negative |
| **Priority** | Medium |
| **Preconditions** | User is authenticated. |
| **Test Steps** | 1. Send `POST /api/v1/knowledge/upload` with a `.txt` or `.png` file in the `file` field.<br>2. Inspect the HTTP status code and error message. |
| **Test Data** | `notes.txt` (`text/plain`) |
| **Expected Result** | `uploadPdf` Multer fileFilter rejects the request with HTTP `400` and message `"Only PDF files are allowed"`; no `Document` record or Pinecone vectors are created. |
| **Actual Result** | Not Executed (Multer `fileFilter` behavior verified in `backend/src/middleware/upload.middleware.js`, not yet covered by an automated HTTP upload test). |
| **Status** | NOT TESTED |

---

#### TC-013: Reject Oversized PDF Exceeding 10 MB Limit
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-013 |
| **Module** | Knowledge Hub (RAG) |
| **Test Scenario** | Reject PDF files larger than `MAX_PDF_SIZE_BYTES` (10 MB) |
| **Test Type** | Boundary / Negative |
| **Priority** | Medium |
| **Preconditions** | User is authenticated. |
| **Test Steps** | 1. Send `POST /api/v1/knowledge/upload` with a `.pdf` file exceeding `10 * 1024 * 1024` bytes.<br>2. Inspect the HTTP status code and error message. |
| **Test Data** | `large.pdf` (`application/pdf`, size > 10 MB) |
| **Expected Result** | `uploadPdf` normalizes Multer `LIMIT_FILE_SIZE` into HTTP `413` with message `"PDF file size must not exceed 10 MB"`. |
| **Actual Result** | Not Executed (Multer `LIMIT_FILE_SIZE` handler verified in `backend/src/middleware/upload.middleware.js`, not yet covered by an automated HTTP upload test). |
| **Status** | NOT TESTED |

---

#### TC-014: Search Indexed PDF Knowledge Base with User Isolation
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-014 |
| **Module** | Knowledge Hub (RAG) |
| **Test Scenario** | Query indexed PDF chunks and enforce strict per-user document ownership |
| **Test Type** | Integration / Negative |
| **Priority** | High |
| **Preconditions** | User A has indexed ready PDFs; User B has separate indexed PDFs. |
| **Test Steps** | 1. Invoke `searchKnowledgeBase` (or `POST /api/v1/knowledge/search`) as User A with a valid `query`.<br>2. Attempt to filter `documentIds` using a document ID owned by User B.<br>3. Verify error handling if embedding/Pinecone fails. |
| **Test Data** | `query: "project architecture"`, `documentIds: [<User B documentId>]` |
| **Expected Result** | Valid search returns formatted chunks with filename, page, and score. Unauthorized `documentIds` are blocked, and embedding/Pinecone errors are caught cleanly without leaking API keys. |
| **Actual Result** | Automated tests passed: `backend/test/knowledge.integration.test.js` (`4 & 5. Knowledge search isolates users and handles DB lookup errors inside try/catch`) and `backend/test/knowledge.tool.test.js` (6/6 tests passing). |
| **Status** | PASS |

---

### Module D: Research Assistant & Tavily MCP

#### TC-015: Submit Valid External Research Query via OpenClaw
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-015 |
| **Module** | Research Assistant (OpenClaw) |
| **Test Scenario** | Execute a deep browser-based research query against local OpenClaw Gateway `/v1/responses` |
| **Test Type** | Positive / Integration |
| **Priority** | High |
| **Preconditions** | `OPENCLAW_GATEWAY_URL` is configured to `http://127.0.0.1:18789` (or `localhost:18789`) with `OPENCLAW_GATEWAY_TOKEN` and `OPENCLAW_AGENT_ID`. |
| **Test Steps** | 1. Invoke `runOpenClawResearch({ query })` with a valid research query.<br>2. Verify the outbound `POST /v1/responses` request payload (`model`, `input`) and extracted `output_text`. |
| **Test Data** | `query: "Compare React 19 and React 18 server actions"` |
| **Expected Result** | Request posts to `http://127.0.0.1:18789/v1/responses` with `model: "openclaw/<agentId>"` and returns `{ ok: true, text }` containing extracted `output_text`. |
| **Actual Result** | Automated test failed in `backend/test/openclaw.tool.test.js:59` (`runOpenClawResearch posts to /v1/responses with openclaw/<agentId> and extracts output_text`): actual `model` was `'openclaw'`, expected `'openclaw/research'`. |
| **Status** | FAIL |

---

#### TC-016: Reject Empty or Invalid Research / Knowledge Search Query
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-016 |
| **Module** | Research Assistant & Knowledge Search |
| **Test Scenario** | Reject blank or non-string research/search queries before invoking external services |
| **Test Type** | Negative / Boundary |
| **Priority** | Medium |
| **Preconditions** | User is authenticated. |
| **Test Steps** | 1. Send `POST /api/v1/knowledge/search` with `{ "query": "   " }` or `{ "topK": 50 }`.<br>2. Invoke `openClawResearch` tool schema with `{ "query": "" }`. |
| **Test Data** | `{ "query": "   " }`, `{ "topK": 50 }` |
| **Expected Result** | `searchKnowledgeValidator` returns HTTP `422` (`"Search query cannot be empty"`, `"topK must be an integer between 1 and 20"`); `openClawResearch` Zod schema (`z.string().min(1)`) rejects empty queries. |
| **Actual Result** | Not Executed (validation rules verified in `backend/src/validators/knowledge.validator.js` and `backend/src/services/ai/openclaw.tool.js`, not directly exercised by automated tests). |
| **Status** | NOT TESTED |

---

#### TC-017: Tavily MCP Lazy Initialization and Unavailable Fallback
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-017 |
| **Module** | Research Assistant (Tavily MCP) |
| **Test Scenario** | Lazily initialize Tavily MCP tools on first chat request and fall back to `[]` if `TAVILY_URL` is missing or unreachable |
| **Test Type** | Integration / Negative |
| **Priority** | Medium |
| **Preconditions** | `TAVILY_URL` is unset or unreachable. |
| **Test Steps** | 1. Start backend server without `TAVILY_URL` configured.<br>2. Send a chat message via `POST /api/v1/conversation` to trigger `getMcpTools()`.<br>3. Verify chat continues functioning without crashing. |
| **Test Data** | `TAVILY_URL` unset |
| **Expected Result** | Server starts cleanly without top-level MCP failure; `getMcpTools()` logs a warning, returns `[]`, and the chat agent proceeds using remaining tools without throwing an unhandled error. |
| **Actual Result** | Not Executed as a dedicated unit test (lazy `getMcpTools()` implementation verified in `backend/src/controller/conversation.controller.js`). |
| **Status** | NOT TESTED |

---

### Module E: External Integrations (OpenClaw Safety & n8n Report Automation)

#### TC-018: OpenClaw Unavailable, Non-Loopback, and Error Handling
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-018 |
| **Module** | External Integrations (OpenClaw) |
| **Test Scenario** | Reject non-loopback/non-18789 URLs, handle timeouts/HTTP errors, and prevent secret leakage or answer fabrication |
| **Test Type** | Negative / Integration |
| **Priority** | High |
| **Preconditions** | OpenClaw Gateway is unconfigured, unreachable, or configured with a disallowed external URL. |
| **Test Steps** | 1. Call `runOpenClawResearch` with an external URL (e.g., `https://example.com`) or non-`18789` port.<br>2. Simulate missing configuration, HTTP `401`, and request timeout/abort.<br>3. Call `openClawResearch` tool when `runResearch` returns `{ ok: false }`. |
| **Test Data** | External URL; timeout simulation; HTTP `401` response |
| **Expected Result** | Disallowed URLs are rejected; missing config, timeouts, and HTTP errors return `{ ok: false, message }` without exposing `OPENCLAW_GATEWAY_TOKEN`; tool instructs the LLM not to fabricate results. |
| **Actual Result** | Automated tests passed: 5 of 6 tests in `backend/test/openclaw.tool.test.js` (`rejects external or non-18789 gateway URLs`, `returns safe message when configuration is missing`, `handles timeout and external abort cancellation`, `handles HTTP and network errors without leaking gateway token`, `openClawResearch tool passes only query and prevents fabrication on failure`). |
| **Status** | PASS |

---

#### TC-019: Deliver Research Report via n8n Webhook
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-019 |
| **Module** | External Integrations (n8n) |
| **Test Scenario** | Trigger one-click delivery of the latest completed assistant response to a registered or custom email via n8n |
| **Test Type** | Positive / Integration |
| **Priority** | High |
| **Preconditions** | Conversation belongs to the authenticated user and contains at least one non-empty completed `assistant` message; `N8N_WEBHOOK_URL` is configured. |
| **Test Steps** | 1. Click **Send Research Report** on the latest completed assistant message in `ChatPage` (or call `POST /api/v1/conversation/:conversationId/report`).<br>2. Choose `registered` (or `custom` with valid `customEmail`) and submit.<br>3. Verify the webhook payload and response. |
| **Test Data** | `{ "recipientMode": "registered" }` |
| **Expected Result** | Backend posts `{ topic, recipientEmail, userName, researchContent }` to `N8N_WEBHOOK_URL` and returns HTTP `200` with `{ conversationId, topic, recipientEmail, documentUrl }`. UI displays delivery confirmation. |
| **Actual Result** | Automated tests passed: `backend/test/n8n.report.service.test.js` (`deliverResearchReport posts expected payload and returns documentUrl on success`) and `frontend/src/features/conversation/UI/chat.test.jsx` (`shows Send Research Report only on the latest completed assistant message and delivers via registered email`). |
| **Status** | PASS |

---

#### TC-020: n8n Report Delivery Error, Timeout, and Custom Email Validation
| Field | Details |
| --- | --- |
| **Test Case ID** | TC-020 |
| **Module** | External Integrations (n8n) |
| **Test Scenario** | Handle missing webhook config (`503`), n8n HTTP/payload failures (`502`), timeouts (`504`) without retrying, and invalid custom email |
| **Test Type** | Negative |
| **Priority** | High |
| **Preconditions** | User is authenticated on a conversation with a completed assistant message. |
| **Test Steps** | 1. Submit report delivery with an invalid `customEmail` in `SendReportModal`.<br>2. Simulate missing `N8N_WEBHOOK_URL`, HTTP `502` / `success: false` from n8n, and request timeout (`AbortError`).<br>3. Verify retry count and UI error message. |
| **Test Data** | Invalid `customEmail: "not-an-email"`; mocked n8n `504` timeout |
| **Expected Result** | Invalid custom email is blocked before submission. Missing webhook throws `503`; n8n failure throws `502` without retry; timeout throws `504` without retry (preventing duplicate emails) and UI displays timeout guidance. |
| **Actual Result** | Automated tests passed: `backend/test/n8n.report.service.test.js` (5/5 error/timeout tests passing) and `frontend/src/features/conversation/UI/chat.test.jsx` (`validates custom email and displays timeout guidance on 504 error`). |
| **Status** | PASS |

---

## 8. Test Execution Summary

Automated checks executed on the current repository state (without modifying application code or tests):

| Command | Scope | Result | Notes |
| --- | --- | --- | --- |
| `npm run lint` | ESLint 9 across workspace | Passed | Static analysis only (not a functional test) |
| `npm test -w frontend` | Vitest (`4` files, `21` tests) | **21 / 21 Passed** | Covers `auth.api`, `conversation.api`, `auth` UI, and `chat` UI with mocked APIs |
| `npm test -w backend` | `node --test` (`7` files, `38` tests) | **37 / 38 Passed, 1 Failed** | `openclaw.tool.test.js:59` failed (`'openclaw'` vs `'openclaw/research'`); all other 37 tests passed |

---

## 9. Known Limitations / Untested Scenarios

1. **Knowledge Hub Frontend UI Tests Missing:** `frontend/src/features/knowledge/` (`KnowledgePage`, `PdfUploader`, `DocumentList`) currently has no automated Vitest/RTL tests.
2. **Conversation & Knowledge HTTP Route Validation Tests Missing:** No automated Supertest HTTP tests directly cover `POST /api/v1/conversation` empty-message validation (`TC-007`), `POST /api/v1/knowledge/upload` unsupported file types (`TC-012`), `>10 MB` file size limits (`TC-013`), or `POST /api/v1/knowledge/search` validator rules (`TC-016`).
3. **Tavily MCP Unit Test Missing:** `getMcpTools()` lazy initialization and fallback (`TC-017`) is verified in source code but lacks a dedicated automated test.
4. **OpenClaw Model Formatting Regression:** `TC-015` currently fails in `backend/test/openclaw.tool.test.js:59` because `backend/src/services/research/openclaw.service.js` (modified in the working tree) sends `model: 'openclaw'` instead of `'openclaw/research'`.
5. **Mocked External Services in Automated Tests:** Automated suites mock Cohere, Groq, Pinecone, OpenClaw, and n8n; live third-party integration behavior requires manual testing in a configured environment.
