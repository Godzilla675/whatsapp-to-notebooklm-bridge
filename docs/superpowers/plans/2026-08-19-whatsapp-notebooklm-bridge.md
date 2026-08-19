# WhatsApp to NotebookLM Auto PDF Uploader Bridge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a production-ready, VPS/VM-deployable service that connects as a WhatsApp Linked Device (Multi-Device protocol), intercepts PDF attachments from configured WhatsApp groups, and uploads them automatically to assigned Google NotebookLM notebooks, managed via a minimalist Mono Web UI.

**Architecture:** Node.js/TypeScript monolithic service containing a Baileys WhatsApp client, an event-driven mapping router, an automated NotebookLM uploader engine (Playwright headless with cookie/session authentication and batch RPC fallback), SQLite for state and queue persistence, an Express & WebSocket server, and a sleek modern Mono UI SPA frontend.

**Tech Stack:** 
- Backend: Node.js (v20+), TypeScript, `@whiskeysockets/baileys`, `qrcode-terminal` & `qrcode`, `playwright`, `better-sqlite3` (or sqlite3/sql.js wrapper for cross-platform portability), `express`, `ws`, `zod`, `dotenv`, `pino` logger.
- Frontend: Vite, React, Tailwind CSS, Lucide React icons, JetBrains Mono & Inter typography, WebSocket client.
- Testing: `vitest`, `supertest`, Playwright E2E.
- Deployment: Docker, Docker Compose, systemd unit file, automated install scripts for Linux VPS.

---

## File Structure

```
.
├── package.json
├── tsconfig.json
├── vite.config.ts
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── README.md
├── scripts/
│   ├── install-vps.sh
│   └── whatsapp-notebooklm.service
├── src/
│   ├── config.ts                    # Global configuration & env validation
│   ├── types.ts                     # Common TypeScript interfaces
│   ├── db/
│   │   ├── schema.ts                # SQLite tables & indexes definition
│   │   ├── database.ts              # DB connection & migration manager
│   │   ├── mappingRepository.ts     # CRUD for WhatsApp group <-> NotebookLM mapping
│   │   ├── uploadRepository.ts      # Queue & upload history tracking
│   │   └── settingsRepository.ts    # System config & Google session store
│   ├── whatsapp/
│   │   ├── client.ts                # Baileys Multi-Device socket manager
│   │   ├── authState.ts             # SQLite/filesystem auth credential storage
│   │   └── messageParser.ts         # PDF detection and media extraction
│   ├── notebooklm/
│   │   ├── uploader.ts              # Playwright/RPC uploader coordinator
│   │   ├── browserSession.ts        # Google auth cookies & storage state manager
│   │   └── queueWorker.ts           # Background queue worker with retry & backoff
│   ├── bridge/
│   │   └── bridgeController.ts      # Event orchestrator connecting WhatsApp -> DB -> Queue
│   ├── server/
│   │   ├── app.ts                   # Express server setup & middleware
│   │   ├── ws.ts                    # WebSocket manager for live events & QR stream
│   │   └── routes/
│   │       ├── statusRoutes.ts      # Health & connection diagnostics
│   │       ├── whatsappRoutes.ts    # QR, pairing code, groups list, disconnect
│   │       ├── mappingRoutes.ts     # Mappings CRUD
│   │       ├── uploadRoutes.ts      # Upload queue, manual upload, retries
│   │       ├── settingsRoutes.ts    # Google session config & settings
│   │       └── logRoutes.ts         # System logs
│   └── index.ts                     # Main daemon entrypoint
├── client/
│   ├── index.html
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── index.css                # Mono design system & dark theme tokens
│   │   ├── components/
│   │   │   ├── Header.tsx           # Minimalist top nav & status pills
│   │   │   ├── WhatsAppLinkCard.tsx # Live QR code / Pairing code modal & card
│   │   │   ├── MappingTable.tsx     # Group to notebook manager + modal
│   │   │   ├── UploadQueueTable.tsx # Live queue, progress, retry buttons
│   │   │   ├── ManualUploadModal.tsx# Test upload playground
│   │   │   ├── SettingsModal.tsx    # Google session cookies & preferences
│   │   │   └── LogsViewer.tsx       # Live terminal log viewer
│   │   ├── hooks/
│   │   │   └── useWebSocket.ts      # Real-time state synchronization
│   │   └── api/
│   │       └── client.ts            # Typed REST API client
└── tests/
    ├── unit/
    │   ├── messageParser.test.ts
    │   ├── database.test.ts
    │   └── queueWorker.test.ts
    ├── integration/
    │   └── api.test.ts
    └── e2e/
        └── ui.test.ts
```

---

## Tasks Decomposition

### Task 1: Project Scaffold & Environment Setup
- Initialize `package.json` with dependencies and scripts (`build`, `start`, `dev`, `test`).
- Configure `tsconfig.json`, `tsconfig.server.json`, `vite.config.ts`, Tailwind CSS, and `.env.example`.

### Task 2: Database Schema & Repositories (TDD)
- Create SQLite database layer with migrations (`db/database.ts`).
- Implement `mappingRepository`, `uploadRepository`, and `settingsRepository`.
- Write unit tests verifying schema creation, CRUD operations, indexing, and deduplication queries.

### Task 3: WhatsApp Baileys Integration & Message Parser (TDD)
- Implement `src/whatsapp/messageParser.ts` to detect PDF documents from incoming Baileys messages, extract filenames, mimetypes, captions, and compute SHA-256 hashes.
- Implement `src/whatsapp/authState.ts` to safely store Baileys auth credentials.
- Implement `src/whatsapp/client.ts` to manage the Baileys socket lifecycle, QR code event emission, pairing code generation, and auto-reconnect.
- Write unit tests for message parsing, group filtering, and auth state handling.

### Task 4: NotebookLM Automation & Queue Worker (TDD)
- Implement `src/notebooklm/browserSession.ts` to validate and store Google cookies/session state.
- Implement `src/notebooklm/uploader.ts` supporting Playwright headless navigation to `notebooklm.google.com/notebook/:id`, injecting PDFs, and confirming upload success.
- Implement `src/notebooklm/queueWorker.ts` with retry exponential backoff, status transitions, and error capture.
- Write unit tests for queue processing, retries, and error resilience.

### Task 5: Bridge Controller & Event Orchestrator (TDD)
- Implement `src/bridge/bridgeController.ts` which binds WhatsApp media receipt events -> check active group mapping -> queue upload -> process through NotebookLM worker -> broadcast updates.
- Write unit & integration tests simulating WhatsApp PDF events and verifying end-to-end database tracking.

### Task 6: REST API & WebSocket Real-time Server (TDD)
- Implement Express routes for status, WhatsApp operations, mappings, uploads, settings, and logs.
- Implement WebSocket broadcast server in `src/server/ws.ts`.
- Write Supertest integration tests for all API endpoints.

### Task 7: Sleek Mono UI Frontend
- Implement minimalist monochrome UI in `client/` using React, Tailwind CSS, Lucide icons, and Geist/Inter typography.
- Build live WhatsApp Link Card (dynamic QR code, pairing code, active connection details).
- Build Group <-> NotebookLM Mappings Manager (group selection dropdown, notebook ID input, auto-upload switch).
- Build Live Upload Activity Table with retry buttons, status badges, and file preview info.
- Build Manual Upload Tester (drag & drop any PDF directly to NotebookLM).
- Build Google Session Settings (Cookie importer, instructions, connection tester).
- Build Live Log Viewer.

### Task 8: VPS & Production Deployment Artifacts
- Create `Dockerfile` with multi-stage build including Chromium dependencies for headless Playwright.
- Create `docker-compose.yml` with persistent data volumes.
- Create systemd service unit file `scripts/whatsapp-notebooklm.service`.
- Create one-click VPS installer script `scripts/install-vps.sh`.
- Create comprehensive documentation in `README.md`.

### Task 9: Verification, End-to-End Testing & Git Push
- Run all unit and integration test suites.
- Launch application, perform automated UI/API verification with Playwright.
- Spawn QA / testing subagent to thoroughly audit frontend, backend, and security boundaries.
- Initialize Git repository and commit all assets with clear descriptive messages.
