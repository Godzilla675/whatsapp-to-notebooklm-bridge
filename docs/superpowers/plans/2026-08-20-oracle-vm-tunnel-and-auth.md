# Oracle Cloud VM, Remote Tunnel & Device Passcode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement persistent device passcode authentication (default `159357258654`), embedded Cloudflare Tunnel manager for instant remote HTTPS URL generation, and Oracle Cloud VM automated deployment scripts and ARM64/AMD64 support.

**Architecture:** 
- SQLite `sessions` table + `AuthRepository` for persistent device token lifecycle.
- Express auth middleware protecting all API endpoints & WebSocket handshake.
- Built-in `TunnelManager` spawning `cloudflared` to expose `https://*.trycloudflare.com` and reporting the public link to the UI & terminal.
- Mono UI Lock Screen with persistent `localStorage` token storage.
- Oracle Cloud VM one-click setup script (`scripts/install-oracle-vm.sh`) configuring firewalls, dependencies, and systemd.

---

## Tasks Decomposition

### Task 1: Auth Repository & Session Database Layer (TDD)
- Update SQLite schema to add `sessions` table.
- Implement `src/db/authRepository.ts` to create, validate, update last seen, and revoke tokens.
- Add password verification logic with bcrypt/crypto hash or constant-time comparison against master passcode.
- Write unit tests in `tests/unit/authRepository.test.ts`.

### Task 2: Express Auth Middleware & REST Auth Routes (TDD)
- Create `src/server/middleware/authMiddleware.ts` extracting bearer token / cookie / query param and verifying against `AuthRepository`.
- Create `src/server/routes/authRoutes.ts` with `/api/auth/login`, `/api/auth/check`, `/api/auth/logout`.
- Protect all existing `/api/*` routes and WebSocket `/ws` connection handshake with auth verification.
- Write integration tests in `tests/integration/auth.test.ts`.

### Task 3: Cloudflare Tunnel Integration (`src/tunnel/`)
- Implement `src/tunnel/tunnelManager.ts` to manage `cloudflared` process, capture public URL (`https://*.trycloudflare.com`), store URL in settings, and emit WebSocket update.
- Expose tunnel status in `/api/status` and add start/stop controls in settings.

### Task 4: Frontend Mono UI Lock Screen & Auth Interceptor
- Implement `client/src/components/LockScreen.tsx` with minimalist passcode input, masked PIN display, and error state.
- Update `client/src/api/client.ts` to include `Authorization: Bearer <token>` in all requests and handle 401.
- Update `client/src/hooks/useWebSocket.ts` to pass token in connection URL (`/ws?token=<token>`).
- Update `client/src/App.tsx` to display `LockScreen` when unauthenticated, and store token permanently in `localStorage`.
- Add "Public Tunnel Link" pill / banner in `Header.tsx` and `SettingsModal.tsx`.

### Task 5: Oracle Cloud VM Deployment Scripts & Docker Enhancements
- Create `scripts/install-oracle-vm.sh` with OCI iptables/ufw port configuration, cloudflared installation, Node 20 LTS, Playwright Chromium dependencies, and systemd service setup.
- Update `scripts/whatsapp-notebooklm.service` to include tunnel configuration.
- Update `Dockerfile` and `docker-compose.yml` for ARM64/AMD64 Oracle VM compatibility.
- Update `README.md` with complete Oracle Cloud VM deployment guide.

### Task 6: Full Verification, E2E Playwright Tests & Git Push
- Write E2E test in `tests/e2e/auth.test.ts` verifying password prompt on first visit, entering `159357258654`, verifying device persistence on reload, and testing tunnel URL display.
- Run complete test suite (`npm test`).
- Commit and push to GitHub repository.
