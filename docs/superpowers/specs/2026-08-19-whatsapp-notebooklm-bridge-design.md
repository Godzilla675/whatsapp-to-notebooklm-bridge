# WhatsApp to Google NotebookLM Auto PDF Uploader Bridge

## 1. Overview & Objectives
An enterprise-grade, lightweight, VPS/VM-ready daemon and web application that connects as a WhatsApp Linked Device (Multi-Device protocol), monitors designated WhatsApp groups in real-time, extracts incoming PDF attachments, and automatically uploads them into user-assigned Google NotebookLM notebooks.

The system features a refined **Mono UI** (high-contrast monochrome / slate dark aesthetic inspired by Linear, Vercel, and Raycast) to effortlessly map WhatsApp groups to NotebookLM notebooks, monitor upload queues, inspect real-time logs, link WhatsApp via QR/Pairing code, and manage Google credentials.

---

## 2. System Architecture

```
+-----------------------------------------------------------------------------------+
|                                 VPS / Server Host                                 |
|                                                                                   |
|  +---------------------+      +---------------------+      +-------------------+  |
|  |   WhatsApp Client   |      |  Bridge Controller  |      |   NotebookLM      |  |
|  |   (@whiskeysockets/ | ---> |  & Mapping Engine   | ---> |   Uploader Worker |  |
|  |        baileys)     |      |   (SQLite / Bus)    |      | (Playwright/RPC)  |  |
|  +---------------------+      +---------------------+      +-------------------+  |
|             ^                            |                           |            |
|             |                            v                           v            |
|       [QR/Pair Code]             [Storage & DB]              [Google Session]     |
|             |                            |                           |            |
|  +-----------------------------------------------------------------------------+  |
|  |                     Express / Fastify REST & WebSocket API                  |  |
|  +-----------------------------------------------------------------------------+  |
|                                          ^                                        |
|                                          | HTTP / WS                              |
|  +-----------------------------------------------------------------------------+  |
|  |                 Mono Web UI (Vite + React / Modern Tailwind)                |  |
|  |  - WhatsApp Device Linker (QR / Pairing Code)                               |  |
|  |  - Group <-> NotebookLM Mappings Manager                                    |  |
|  |  - Upload Queue & Live Audit Logs                                           |  |
|  |  - Google Account / Session Manager                                         |  |
|  |  - System Diagnostics & Manual PDF Tester                                   |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## 3. Core Subsystems

### 3.1 WhatsApp Linked Device Service (`src/whatsapp/`)
- **Engine**: `@whiskeysockets/baileys` (Multi-Device Baileys engine with persistent auth state stored in SQLite / local auth directory).
- **Authentication**:
  - Dynamic QR code generation streamed in real-time via WebSocket to the Mono UI.
  - 8-digit Pairing Code option (alternative for VPS without camera scanning).
  - Automatic reconnection with exponential backoff on disconnects (retaining session credentials).
- **Message Filter & Downloader**:
  - Listens for `messages.upsert` events.
  - Filters messages matching target group JIDs (`@g.us`).
  - Identifies PDF documents (`mimetype: application/pdf` or `.pdf` extension).
  - Decrypts and downloads the PDF media buffer to a staging cache directory (`/data/downloads/`).
  - Emits normalized event: `{ messageId, groupId, groupName, sender, fileName, fileSize, filePath, timestamp }`.

### 3.2 NotebookLM Uploader Engine (`src/notebooklm/`)
- **Dual-Strategy Upload Pipeline**:
  1. **Playwright Headless Automation**: Launches Chromium in headless mode on the VPS (with sandbox flags optimized for Linux VM / Docker). Uses stored Google cookies (`storageState.json` or cookie string). Navigates to `https://notebooklm.google.com/notebook/<notebook_id>`, opens the source upload modal, handles file input injection, and validates upload completion and source list update.
  2. **Direct Google API Fallback / Batch RPC Client**: Supports direct Baton/Batchexecute API calls when valid auth cookies (`SID`, `HSID`, `SSID`, `APISID`, `SAPISID`, `__Secure-*`) are present.
- **Upload Queue & Retry Manager**:
  - Concurrency-controlled worker queue (default 1 concurrent upload to prevent Google rate-limits).
  - Exponential backoff retry (up to 3 attempts with detailed failure reason logging).
  - Deduplication: Computes SHA-256 hash of PDF files to prevent duplicate uploads if configured.

### 3.3 Mapping & Persistence Engine (`src/db/` & `src/services/`)
- **Database**: SQLite via `better-sqlite3` or `sql.js` (lightweight, zero-config, embedded file database located at `data/bridge.db`).
- **Data Models**:
  - `mappings`: `id`, `whatsapp_group_id`, `whatsapp_group_name`, `notebook_id`, `notebook_name`, `is_active`, `auto_upload`, `filename_filter`, `created_at`, `updated_at`.
  - `uploads`: `id`, `file_name`, `file_hash`, `file_size`, `source_group_id`, `source_group_name`, `target_notebook_id`, `status` (`queued`, `uploading`, `completed`, `failed`), `error_message`, `attempts`, `file_path`, `created_at`, `completed_at`.
  - `settings`: Key-value store for app configuration, Google credentials / session token, auto-cleanup settings, notifications.
  - `logs`: Event logs for audit trail and UI log stream.

### 3.4 REST API & WebSocket Server (`src/server/`)
- **Endpoints**:
  - `GET /api/status` - System health, WhatsApp connection status, NotebookLM auth status, queue stats.
  - `GET /api/whatsapp/qr` & `POST /api/whatsapp/pair-code` - Manage WhatsApp connection.
  - `POST /api/whatsapp/disconnect` - Logout / unlink device.
  - `GET /api/whatsapp/groups` - Fetch list of active WhatsApp groups from connected account.
  - `GET /api/mappings` & `POST /api/mappings` & `PUT /api/mappings/:id` & `DELETE /api/mappings/:id` - CRUD for group-notebook associations.
  - `GET /api/uploads` - Paginated upload history with filtering by status and group.
  - `POST /api/uploads/retry/:id` - Retry a failed upload.
  - `POST /api/uploads/manual` - Direct manual upload test (upload any PDF to any notebook).
  - `GET /api/settings` & `PUT /api/settings` - Update Google auth / cookies and system preferences.
  - `GET /api/logs` - Query recent system logs.
  - `WS /ws` - WebSocket for live status, QR updates, upload progress, and log streaming.

### 3.5 Mono UI Frontend (`client/`)
- **Aesthetic**: Minimalist Monochrome Dark Theme ("Mono") using crisp typography (`Geist` / `JetBrains Mono` / `Inter`), sleek borders (`border-zinc-800`), muted slate backdrops, micro-animations, and high-visibility status badges.
- **Views**:
  1. **Control Center / Dashboard**: Live WhatsApp connection card (QR code stream / Pairing Code widget / connected phone number info), Google Auth status banner, live KPI metrics (Total Processed, Pending, Success Rate, Storage Used).
  2. **Group <-> Notebook Mappings**: Table/grid with group avatar/name, target Notebook ID & link, active toggle, filter rules, and "Test Upload" trigger.
  3. **Live Queue & Upload Activity**: Real-time datatable showing recent documents, file size, sender, group, target notebook, status pill, and retry actions.
  4. **Manual Upload Playground**: Drag & drop any PDF, select a mapped notebook or enter notebook ID, test upload directly.
  5. **Settings & VPS Setup**: Google Cookies / Storage State editor, log level, auto-purge downloads after X days, server webhook integration.

---

## 4. Security & VPS Readiness
- **Headless VPS Optimized**: Native support for running inside Docker (`docker-compose up -d`) or as a systemd service (`systemctl start whatsapp-notebooklm`).
- **Google Session Persistence**: Cookies and local storage stored in protected volume (`data/auth/`).
- **WhatsApp Multi-Device Persistence**: Keys stored in `data/baileys_auth/` with automatic session renewal.
- **Graceful Error Handling**: Network interruptions, WhatsApp disconnects, or NotebookLM DOM changes will not crash the daemon; errors are captured in the DB and reported via UI.

---

## 5. Verification & Testing Strategy
- **Unit Tests**:
  - WhatsApp message payload parser (filtering PDFs vs images/audio/text).
  - SHA-256 hash deduplication logic.
  - Mapping engine lookup and route matching.
  - SQLite schema migrations and CRUD operations.
- **Integration Tests**:
  - REST API endpoint tests using Vitest / Supertest.
  - WebSocket event propagation test.
  - Mock NotebookLM uploader flow.
- **E2E / Browser Verification**:
  - Mono UI render test & Playwright browser test to ensure UI controls, mapping forms, modal dialogs, and real-time feeds function flawlessly.
