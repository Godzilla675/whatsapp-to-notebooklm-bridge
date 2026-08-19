# WhatsApp to Google NotebookLM Auto PDF Bridge 🚀

An enterprise-grade, lightweight daemon and web application that connects as a **WhatsApp Linked Device** (Multi-Device protocol), monitors designated WhatsApp groups in real-time, extracts incoming PDF attachments, and automatically uploads them into assigned **Google NotebookLM** notebooks.

Features a sleek **Mono UI** (high-contrast minimalist dark aesthetic inspired by Linear and Vercel) for seamless group mapping, upload queue auditing, manual PDF testing, Google cookie authentication, and live streaming terminal logs.

---

## ✨ Features

- **📱 WhatsApp Multi-Device Linked Client**: Connects natively via `@whiskeysockets/baileys` without requiring an open browser tab for WhatsApp.
- **⚡ Dual Linking Options**:
  - **Live Dynamic QR Code** in Web UI for phone scanning.
  - **8-Digit Pairing Code** for headless cloud VPS/VMs where camera scanning is unavailable.
- **🤖 Automated NotebookLM Ingestion**: Headless Playwright automation worker with session persistence and retry backoff.
- **🗂️ Multi-Group <-> Multi-Notebook Routing**: Effortlessly map multiple WhatsApp groups to distinct NotebookLM notebooks with active/pause toggles and custom naming.
- **🔍 Regex & Substring Filename Filters**: Filter attachments by patterns (e.g. `Exam_.*\.pdf` or `Unit_.*`).
- **🛡️ SHA-256 Deduplication**: Prevents duplicate uploads of identical PDFs sent across chats.
- **🧪 Direct Manual Tester**: Drag & drop test interface to verify Google NotebookLM connectivity instantly.
- **🖥️ Minimalist Mono UI**: High-contrast dark theme built with React 19, Tailwind CSS, Lucide icons, and real-time WebSockets.
- **🐳 VPS & Cloud VM Ready**: One-click Docker Compose deployment and systemd service templates.
- **🔔 Webhook Notifications**: Optional instant webhooks to Discord, Telegram, or Slack on PDF receipt and upload.

---

## 🏗️ Architecture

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
|  |                     Express REST & WebSocket Real-time API                  |  |
|  +-----------------------------------------------------------------------------+  |
|                                          ^                                        |
|                                          | HTTP / WS                              |
|  +-----------------------------------------------------------------------------+  |
|  |                 Mono Web UI (Vite + React / Modern Tailwind)                |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## 🚀 Quick Start (Local or VPS)

### Option 1: Running with Docker Compose (Recommended)

```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/whatsapp-to-notebooklm-bridge.git
cd whatsapp-to-notebooklm-bridge

# 2. Copy environment file
cp .env.example .env

# 3. Start containers
docker-compose up -d

# 4. Open UI in your browser
# http://localhost:3000 (or http://<your-vps-ip>:3000)
```

### Option 2: Running Directly on Linux VPS / VM

```bash
# Run the automated installer as root:
sudo bash scripts/install-vps.sh
```

Or manually:

```bash
# 1. Install Node.js 20+ and dependencies
npm ci
npx playwright install --with-deps chromium

# 2. Build client and server
npm run build

# 3. Start daemon
npm start
```

---

## 🔑 Google NotebookLM Authentication Setup

1. Open [notebooklm.google.com](https://notebooklm.google.com) in your Chrome or Firefox browser and make sure you are logged in.
2. Press <kbd>F12</kbd> (DevTools) > Go to **Application** / **Storage** tab > **Cookies** > `https://notebooklm.google.com`.
3. Or use the free extension **Cookie-Editor** (click *Export* > *Export as Header String*).
4. In the Bridge Web UI, go to **Settings** > Paste your cookie header string (e.g. `SID=...; HSID=...; SSID=...; __Secure-1PSID=...`).
5. Click **Test Connection** to confirm Google authentication.

---

## 📱 WhatsApp Linking Guide

1. Open the Web Dashboard at `http://<your-ip>:3000`.
2. **Via QR Code**:
   - Open WhatsApp on your phone > **Settings** > **Linked Devices** > **Link a Device**.
   - Scan the QR code displayed on the screen.
3. **Via Pairing Code (Headless VPS)**:
   - Click the **Pairing Code (VPS)** tab.
   - Enter your phone number with country code (e.g. `+15551234567`).
   - Open WhatsApp on phone > **Linked Devices** > **Link with phone number instead** > enter the 8-digit code.

---

## 🗺️ Creating Group <-> NotebookLM Mappings

1. In the Web UI, navigate to the **Group Mappings** tab.
2. Click **+ Add Mapping**.
3. Select your WhatsApp group from the synced dropdown.
4. Paste your target **NotebookLM Notebook ID** (extracted from URL `https://notebooklm.google.com/notebook/<ID>`).
5. Optionally specify a **Filename Regex Filter** (e.g. `Biology.*\.pdf`).
6. Click **Create Mapping**.
7. Any PDF sent in that WhatsApp group will now automatically download, queue, and upload to Google NotebookLM!

---

## 📡 REST API & WebSocket Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/status` | System health, WhatsApp state, NotebookLM auth, and queue metrics |
| `GET` | `/api/whatsapp/status` | Real-time WhatsApp connection status |
| `GET` | `/api/whatsapp/groups` | List all synced WhatsApp groups |
| `POST` | `/api/whatsapp/pair-code` | Request an 8-digit pairing code (`{ phoneNumber: string }`) |
| `POST` | `/api/whatsapp/disconnect` | Unlink and disconnect WhatsApp device |
| `GET` | `/api/mappings` | List all group-to-notebook mappings |
| `POST` | `/api/mappings` | Create or update group mapping |
| `PUT` | `/api/mappings/:id` | Update mapping configuration |
| `DELETE` | `/api/mappings/:id` | Remove mapping |
| `GET` | `/api/uploads` | Query upload queue and history |
| `POST` | `/api/uploads/retry/:id` | Retry a failed PDF upload |
| `POST` | `/api/uploads/manual` | Direct manual multipart PDF upload test |
| `GET` | `/api/settings` | Retrieve configuration |
| `POST` | `/api/settings` | Save Google cookies, auto-purge, and webhooks |
| `POST` | `/api/settings/verify-google` | Run live Playwright authentication test |
| `GET` | `/api/logs` | Fetch system audit logs |
| `WS` | `/ws` | Live WebSocket event stream |

---

## 🧪 Testing & Verification

Run the full test suite:

```bash
npm test
```

Includes comprehensive unit and integration tests covering message parsing, SQLite migrations, queue worker retries, event routing, and REST endpoints.

---

## 📜 License

MIT License.
