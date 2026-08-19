# Oracle Cloud VM, Cloudflare Remote Tunnel & Device Passcode Authentication Spec

## 1. Overview & Objectives
Enhance the WhatsApp to NotebookLM PDF Bridge for seamless deployment on **Oracle Cloud Infrastructure (OCI) VMs** (supporting both x86_64 and ARM64 Ampere instances), with zero-configuration **remote public access via Cloudflare Tunnels (Quick Tunnel)**, and secure **persistent device passcode authentication** (passcode `159357258654` remembered permanently on authenticated devices).

---

## 2. Architecture & Subsystems

```
+-----------------------------------------------------------------------------------------+
|                                    Remote User Device                                   |
|                        (Phone / Tablet / Laptop anywhere in the world)                  |
|                                                |                                        |
|                       HTTPS Public URL (e.g. *.trycloudflare.com)                       |
|                                                v                                        |
|  +-----------------------------------------------------------------------------------+  |
|  |                            Oracle Cloud VM Instance                               |  |
|  |                                                                                   |  |
|  |  +---------------------+                                                          |  |
|  |  |  Cloudflare Tunnel  | (cloudflared zero-ingress encrypted tunnel)              |  |
|  |  |  (Quick / Named)    | ---> Maps public HTTPS -> localhost:3000                 |  |
|  |  +---------------------+                                                          |  |
|  |             |                                                                     |  |
|  |             v                                                                     |  |
|  |  +-----------------------------------------------------------------------------+  |  |
|  |  |                 Express Server + WebSocket Auth Middleware                  |  |  |
|  |  |  - Validates persistent device token (Header / Cookie / Query param)        |  |  |
|  |  |  - Auth Endpoints: POST /api/auth/login, GET /api/auth/check                |  |  |
|  |  +-----------------------------------------------------------------------------+  |  |
|  |             |                                                                     |  |
|  |             +---> [Auth Valid] ---> Allow REST API & WebSocket Stream             |  |
|  |             +---> [Auth Invalid] -> Returns 401 Unauthorized                      |  |
|  |                                                                                   |  |
|  |  +-----------------------------------------------------------------------------+  |  |
|  |  |                        Mono Web UI (with Lock Screen)                       |  |  |
|  |  |  - Checks localStorage device token on load                                 |  |  |
|  |  |  - If unauthenticated: displays minimalist Mono Keypad / Passcode screen    |  |  |
|  |  |  - On entering '159357258654': saves token to localStorage forever          |  |  |
|  |  |  - Authenticated device never sees password prompt again                     |  |  |
|  |  +-----------------------------------------------------------------------------+  |  |
|  +-----------------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------------+
```

---

## 3. Detailed Components

### 3.1 Device Passcode Authentication
- **Default Master Passcode**: `159357258654` (stored in settings repository / `.env`, customizable).
- **Session & Device Tokens**:
  - `sessions` table in SQLite: `token TEXT PRIMARY KEY, device_name TEXT, ip_address TEXT, created_at TEXT, last_seen_at TEXT`.
  - When a device submits the correct passcode:
    - Server creates a cryptographically secure 64-char hex device token (`crypto.randomBytes(32).toString('hex')`).
    - Stored in SQLite database.
    - Client stores token in `localStorage.setItem('bridge_auth_token', token)`.
  - **Auth Middleware**:
    - Protects `/api/*` (except `/api/auth/login`, `/api/auth/check`) and `/ws`.
    - Accepts token in `Authorization: Bearer <token>` header, `X-Auth-Token` header, cookie, or `?token=<token>` (for WebSocket).
  - **Client UI Lock Screen**:
    - Sleek Mono Passcode dialog with password masking, instant feedback, and remember-device badge.
    - Automatic token verification on startup.

### 3.2 Cloudflare Tunnel Remote Access
- **Integration**:
  - Embedded `cloudflared` runner / manager (`src/tunnel/cloudflared.ts`).
  - Capable of downloading/running `cloudflared tunnel --url http://localhost:3000` (Quick Tunnel) automatically if enabled in `.env` (`ENABLE_TUNNEL=true`) or via UI setting / CLI command.
  - Automatically captures the public HTTPS URL (e.g. `https://xyz-abc.trycloudflare.com`), stores it in settings, and broadcasts it to terminal and UI.
  - No domain or Cloudflare account required for Quick Tunnel! Works instantly out of the box.

### 3.3 Oracle Cloud VM Deployment Optimizations
- **Oracle Linux & Ubuntu VM Ready**:
  - Script `scripts/install-oracle-vm.sh`:
    - Handles Oracle Linux (yum/dnf) and Ubuntu/Debian (apt).
    - Automatically configures Oracle Linux firewall / `iptables` / `firewalld` to allow port 3000 if accessing via direct public IP.
    - Installs Node.js 20 LTS, Playwright Chromium dependencies (with ARM64 / x86_64 auto-detection).
    - Installs and configures `cloudflared` for immediate HTTPS link generation.
    - Sets up auto-restarting systemd service.
- **Docker Compose for OCI**:
  - Multi-arch Dockerfile supporting `linux/amd64` and `linux/arm64`.

---

## 4. Verification Plan
- Unit tests for password validation, session token generation, verification, and revocation in SQLite.
- Integration tests for auth routes (`/api/auth/login`, `/api/auth/check`, protected routes returning 401 without token, 200 with token).
- E2E Playwright browser tests verifying lock screen behavior, entering passcode `159357258654`, verifying device persistence on page reload.
