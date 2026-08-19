#!/usr/bin/env bash
set -e

# ==============================================================================
# WhatsApp to NotebookLM Auto PDF Bridge - VPS One-Click Installer
# Ubuntu / Debian / CentOS / Rocky Linux
# ==============================================================================

echo "=========================================================="
echo "🚀 WhatsApp to NotebookLM PDF Bridge - VPS Installer"
echo "=========================================================="

INSTALL_DIR="/opt/whatsapp-notebooklm-bridge"

# 1. Check Root
if [ "$EUID" -ne 0 ]; then
  echo "❌ Please run this script as root (e.g. sudo bash install-vps.sh)"
  exit 1
fi

# 2. Update packages & install Node.js 20 LTS if missing
if ! command -v node &> /dev/null; then
  echo "📦 Installing Node.js 20 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs build-essential
fi

echo "✅ Node.js version: $(node -v)"
echo "✅ NPM version: $(npm -v)"

# 3. Create install dir if not inside
if [ "$PWD" != "$INSTALL_DIR" ]; then
  echo "📂 Deploying to $INSTALL_DIR..."
  mkdir -p "$INSTALL_DIR"
  cp -r . "$INSTALL_DIR"
  cd "$INSTALL_DIR"
fi

# 4. Install dependencies and Playwright Chromium
echo "📥 Installing dependencies and Playwright browser..."
npm ci
npx playwright install --with-deps chromium

# 5. Build application
echo "🔨 Building client and server..."
npm run build

# 6. Copy default .env if missing
if [ ! -f .env ]; then
  cp .env.example .env
  echo "📄 Created default .env"
fi

# 7. Setup systemd service
echo "⚙️ Setting up systemd service..."
cp scripts/whatsapp-notebooklm.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable whatsapp-notebooklm
systemctl restart whatsapp-notebooklm

echo "=========================================================="
echo "🎉 Installation Complete!"
echo "----------------------------------------------------------"
echo "👉 Service Status: systemctl status whatsapp-notebooklm"
echo "👉 Service Logs:   journalctl -u whatsapp-notebooklm -f"
echo "👉 Web Dashboard:  http://$(curl -s ifconfig.me):3000"
echo "=========================================================="
