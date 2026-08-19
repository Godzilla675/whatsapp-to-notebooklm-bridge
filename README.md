# WhatsApp to Google NotebookLM Auto PDF Bridge 🚀

An enterprise-grade, lightweight daemon and web application that connects as a **WhatsApp Linked Device** (Multi-Device protocol), monitors designated WhatsApp groups in real-time, extracts incoming PDF attachments, and automatically uploads them into assigned **Google NotebookLM** notebooks.

Optimized for **Oracle Cloud Infrastructure (OCI) VMs**, standard cloud VPS instances, and Docker, featuring **zero-config public remote access via Cloudflare Tunnel** and **permanent device passcode security** (`159357258654`).

---

## ✨ Features

- **📱 WhatsApp Multi-Device Linked Client**: Connects natively via `@whiskeysockets/baileys` without requiring an open browser tab for WhatsApp.
- **⚡ Dual Linking Options**:
  - **Live Dynamic QR Code** in Web UI for phone scanning.
  - **8-Digit Pairing Code** for headless cloud VPS/VMs where camera scanning is unavailable.
- **🔒 Persistent Device Passcode Security**: Default passcode `159357258654`. Any new device entering the UI is verified once and remembered permanently in SQLite / browser storage.
- **🌐 Zero-Ingress Remote Cloudflare Tunnel**: Automatic public HTTPS link generation (`https://*.trycloudflare.com`) for instant access from any phone/laptop anywhere without opening firewall ports or port forwarding!
- **☁️ Oracle Cloud VM (OCI) Ready**: One-click installer configuring Oracle Linux / Ubuntu firewall rules (`iptables` / `firewalld`), ARM64 (Ampere A1) / AMD64 support, and systemd service.
- **🤖 Automated NotebookLM Ingestion**: Headless Playwright automation worker with session persistence and retry backoff.
- **🗂️ Multi-Group <-> Multi-Notebook Routing**: Effortlessly map multiple WhatsApp groups to distinct NotebookLM notebooks with active/pause toggles and custom naming.
- **🔍 Regex & Substring Filename Filters**: Filter attachments by patterns (e.g. `Exam_.*\.pdf` or `Unit_.*`).
- **🛡️ SHA-256 Deduplication**: Prevents duplicate uploads of identical PDFs sent across chats.
- **🧪 Direct Manual Tester**: Drag & drop test interface to verify Google NotebookLM connectivity instantly.
- **🖥️ Minimalist Mono UI**: High-contrast dark theme built with React 19, Tailwind CSS, Lucide icons, and real-time WebSockets.
- **🔔 Webhook Notifications**: Optional instant webhooks to Discord, Telegram, or Slack on PDF receipt and upload.

---

## 🏗️ Architecture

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

## 🚀 Quick Start & Oracle Cloud VM Deployment

### Option 1: Oracle Cloud VM (OCI) One-Click Setup (Recommended)

1. SSH into your Oracle Cloud VM (Ubuntu 22.04/24.04 or Oracle Linux 8/9, AMD64 or ARM64 Ampere A1).
2. Clone and run the automated installer:

```bash
git clone https://github.com/Godzilla675/whatsapp-to-notebooklm-bridge.git
cd whatsapp-to-notebooklm-bridge
sudo bash scripts/install-oracle-vm.sh
```

3. The script automatically:
   - Configures Oracle Cloud `iptables` / `firewalld` rules for port 3000.
   - Installs Node.js 20 LTS, Playwright Chromium, and `cloudflared`.
   - Starts the daemon and generates a **Public HTTPS Tunnel Link**!
   - Prints the link to your terminal:
     ```
     🚀 Public Cloudflare Tunnel Active: https://random-word-abc.trycloudflare.com
     ```
4. Open the link on any phone or computer, enter passcode `159357258654`, and you're in! That device will be permanently saved.

---

### Option 2: Docker Compose

```bash
git clone https://github.com/Godzilla675/whatsapp-to-notebooklm-bridge.git
cd whatsapp-to-notebooklm-bridge
cp .env.example .env
docker-compose up -d
```

Open `http://localhost:3000` (or `http://<your-vps-ip>:3000`).

---

### Option 3: General Linux VPS Setup

```bash
sudo bash scripts/install-vps.sh
```

---

## 🔒 Device Passcode & Remote Access

- **Master Passcode**: `159357258654`
- **Permanent Device Memory**: When you enter the passcode on any browser, a persistent token is saved in `localStorage` and SQLite. You will never be asked for the password on that device again unless you explicitly click "Lock Device".
- **Remote Access Tunnel**: Enable `ENABLE_TUNNEL=true` in `.env` or toggle it directly in the **Settings** tab in the Web UI to get an instant public HTTPS link (`https://*.trycloudflare.com`).

---

## 🔑 Google NotebookLM Authentication Setup

1. Open [notebooklm.google.com](https://notebooklm.google.com) in your Chrome or Firefox browser and make sure you are logged in.
2. Press <kbd>F12</kbd> (DevTools) > Go to **Application** / **Storage** tab > **Cookies** > `https://notebooklm.google.com`.
3. Or use the free extension **Cookie-Editor** (click *Export* > *Export as Header String*).
4. In the Bridge Web UI, go to **Settings** > Paste your cookie header string (e.g. `SID=...; HSID=...; SSID=...; __Secure-1PSID=...`).
5. Click **Test Connection** to confirm Google authentication.

---

## 📱 WhatsApp Linking Guide

1. Open the Web Dashboard.
2. **Via QR Code**:
   - Open WhatsApp on your phone > **Settings** > **Linked Devices** > **Link a Device**.
   - Scan the QR code displayed on the screen.
3. **Via Pairing Code (Headless Cloud VM)**:
   - Click the **Pairing Code (VPS)** tab.
   - Enter your phone number with country code (e.g. `+15551234567`).
   - Open WhatsApp on phone > **Linked Devices** > **Link with phone number instead** > enter the 8-digit code.

---

## 🗺️ Group <-> NotebookLM Mappings

1. In the Web UI, navigate to the **Group Mappings** tab.
2. Click **+ Add Mapping**.
3. Select your WhatsApp group from the synced dropdown.
4. Paste your target **NotebookLM Notebook ID** (extracted from URL `https://notebooklm.google.com/notebook/[ID]`).
5. Optionally specify a **Filename Regex Filter** (e.g. `Biology.*\.pdf`).
6. Click **Create Mapping**. Any PDF sent in that WhatsApp group will now automatically sync to Google NotebookLM!

---

## 🧪 Testing & Verification

Run the full automated test suite:

```bash
npm test
```

Includes unit, integration, and E2E Playwright browser user flow tests.

---

## 📜 License

MIT License.
