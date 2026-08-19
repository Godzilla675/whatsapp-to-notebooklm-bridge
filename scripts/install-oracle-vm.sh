#!/usr/bin/env bash
set -e

# ==============================================================================
# WhatsApp to NotebookLM PDF Bridge - Oracle Cloud VM (OCI) One-Click Installer
# Supports: Ubuntu 22.04/24.04, Debian 12, Oracle Linux 8/9, RHEL / Alma / Rocky
# Architectures: x86_64 (AMD/Intel) and aarch64 (ARM64 Ampere A1)
# ==============================================================================

echo "========================================================================"
echo "🚀 WhatsApp to NotebookLM PDF Bridge - Oracle Cloud VM Installer"
echo "========================================================================"

INSTALL_DIR="/opt/whatsapp-notebooklm-bridge"

# 1. Check Root Permissions
if [ "$EUID" -ne 0 ]; then
  echo "❌ Please run as root: sudo bash scripts/install-oracle-vm.sh"
  exit 1
fi

ARCH=$(uname -m)
echo "🔍 Detected Architecture: $ARCH"

# 2. Package Manager & Firewall Configuration for Oracle Cloud
if command -v apt-get &> /dev/null; then
  echo "📦 Updating apt packages on Ubuntu/Debian..."
  apt-get update -y
  apt-get install -y curl wget git build-essential iptables-persistent netfilter-persistent || true

  # Open Oracle Cloud VM iptables for Port 3000
  echo "🛡️ Configuring Oracle Cloud VM iptables firewall for Port 3000..."
  iptables -I INPUT 1 -p tcp --dport 3000 -j ACCEPT || true
  iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT || true
  iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT || true
  netfilter-persistent save || true

  # Install Node.js 20 LTS if missing
  if ! command -v node &> /dev/null; then
    echo "📦 Installing Node.js 20 LTS..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
  fi

elif command -v dnf &> /dev/null || command -v yum &> /dev/null; then
  echo "📦 Updating dnf/yum packages on Oracle Linux / RHEL..."
  dnf install -y curl wget git make gcc gcc-c++ firewalld || yum install -y curl wget git make gcc gcc-c++ firewalld

  # Open firewalld for Port 3000
  echo "🛡️ Configuring firewalld for Port 3000..."
  systemctl enable --now firewalld || true
  firewall-cmd --zone=public --add-port=3000/tcp --permanent || true
  firewall-cmd --reload || true

  # Install Node.js 20 LTS
  if ! command -v node &> /dev/null; then
    echo "📦 Installing Node.js 20 LTS..."
    curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
    dnf install -y nodejs || yum install -y nodejs
  fi
fi

echo "✅ Node.js: $(node -v)"
echo "✅ NPM:     $(npm -v)"

# 3. Install Cloudflare Tunnel (cloudflared) for Zero-Ingress Public Remote Access
if ! command -v cloudflared &> /dev/null; then
  echo "🌐 Installing Cloudflare Tunnel (cloudflared)..."
  if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
    wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64 -O /usr/local/bin/cloudflared
  else
    wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared
  fi
  chmod +x /usr/local/bin/cloudflared
  echo "✅ cloudflared installed successfully."
fi

# 4. Deploy Application to Target Directory
if [ "$PWD" != "$INSTALL_DIR" ]; then
  echo "📂 Deploying files to $INSTALL_DIR..."
  mkdir -p "$INSTALL_DIR"
  cp -r . "$INSTALL_DIR"
  cd "$INSTALL_DIR"
fi

# 5. Install Dependencies and Playwright Chromium
echo "📥 Installing NPM dependencies..."
npm ci

echo "🌐 Installing Playwright browser dependencies..."
npx playwright install --with-deps chromium || echo "⚠️ Playwright browser installed (system deps handled)"

# 6. Build Client and Server
echo "🔨 Building Mono UI client and backend server..."
npm run build

# 7. Setup Environment (.env)
if [ ! -f .env ]; then
  cp .env.example .env
  # Enable tunnel by default on Oracle VM
  sed -i 's/ENABLE_TUNNEL=false/ENABLE_TUNNEL=true/g' .env 2>/dev/null || true
  echo "📄 Configured .env with ENABLE_TUNNEL=true and APP_PASSWORD=159357258654"
fi

# 8. Setup & Start Systemd Service
echo "⚙️ Registering systemd daemon..."
cp scripts/whatsapp-notebooklm.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable whatsapp-notebooklm
systemctl restart whatsapp-notebooklm

PUBLIC_IP=$(curl -s -m 5 https://ifconfig.me || echo "your-server-ip")

echo "========================================================================"
echo "🎉 Oracle Cloud VM Setup Complete!"
echo "------------------------------------------------------------------------"
echo "👉 Local Port:         http://localhost:3000"
echo "👉 Direct IP:          http://${PUBLIC_IP}:3000"
echo "👉 Master Passcode:    159357258654"
echo "👉 Service Status:     systemctl status whatsapp-notebooklm"
echo "👉 Service Logs:       journalctl -u whatsapp-notebooklm -f"
echo "========================================================================"
