#!/usr/bin/env bash
set -e

# ==============================================================================
# WhatsApp to NotebookLM PDF Bridge - Oracle Cloud VM (OCI) One-Click Installer
# Supports: Ubuntu 22.04 / 24.04, Debian 12, Oracle Linux 8 / 9, RHEL / Alma / Rocky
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

# 2. Package Manager & Firewall Configuration for Oracle Cloud VM
if command -v apt-get &> /dev/null; then
  echo "📦 Updating apt packages on Ubuntu/Debian..."
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y curl wget git build-essential iptables-persistent netfilter-persistent libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libgbm1 libpango-1.0-0 libasound2 || true

  # Open Oracle Cloud VM iptables for Port 3000, 80, 443
  # Using -I INPUT 1 to insert before OCI default DROP/REJECT rule
  echo "🛡️ Configuring Oracle Cloud VM iptables firewall rules..."
  iptables -I INPUT 1 -p tcp --dport 3000 -j ACCEPT || true
  iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT || true
  iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT || true

  if command -v ip6tables &> /dev/null; then
    ip6tables -I INPUT 1 -p tcp --dport 3000 -j ACCEPT 2>/dev/null || true
  fi

  # Persist rules across reboot
  netfilter-persistent save 2>/dev/null || true
  if [ -d /etc/iptables ]; then
    iptables-save > /etc/iptables/rules.v4 2>/dev/null || true
  fi

  # Install Node.js 20 LTS if missing or outdated
  if ! command -v node &> /dev/null || [ "$(node -v | cut -d'.' -f1 | tr -d 'v')" -lt 20 ]; then
    echo "📦 Installing Node.js 20 LTS..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
  fi

elif command -v dnf &> /dev/null || command -v yum &> /dev/null; then
  echo "📦 Updating dnf/yum packages on Oracle Linux / RHEL..."
  PKG_MGR="dnf"
  command -v dnf &> /dev/null || PKG_MGR="yum"

  $PKG_MGR install -y curl wget git make gcc gcc-c++ firewalld iptables-services \
    nss atk at-spi2-atk cups-libs libdrm libXcomposite libXdamage libXrandr mesa-libgbm pango alsa-lib libxkbcommon || true

  # Configure firewalld on Oracle Linux 8 / 9
  echo "🛡️ Configuring firewalld for Port 3000, 80, 443..."
  systemctl unmask firewalld 2>/dev/null || true
  systemctl enable --now firewalld 2>/dev/null || true
  firewall-cmd --zone=public --add-port=3000/tcp --permanent 2>/dev/null || true
  firewall-cmd --zone=public --add-port=80/tcp --permanent 2>/dev/null || true
  firewall-cmd --zone=public --add-port=443/tcp --permanent 2>/dev/null || true
  firewall-cmd --reload 2>/dev/null || true

  # Also ensure iptables rule is placed at top for OCI Oracle Linux images
  if command -v iptables &> /dev/null; then
    iptables -I INPUT 1 -p tcp --dport 3000 -j ACCEPT 2>/dev/null || true
    iptables -I INPUT 1 -p tcp --dport 80 -j ACCEPT 2>/dev/null || true
    iptables -I INPUT 1 -p tcp --dport 443 -j ACCEPT 2>/dev/null || true
  fi

  # Install Node.js 20 LTS
  if ! command -v node &> /dev/null || [ "$(node -v | cut -d'.' -f1 | tr -d 'v')" -lt 20 ]; then
    echo "📦 Installing Node.js 20 LTS..."
    dnf module reset nodejs -y 2>/dev/null || true
    dnf module disable nodejs -y 2>/dev/null || true
    curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
    $PKG_MGR install -y nodejs
  fi
fi

echo "✅ Node.js: $(node -v)"
echo "✅ NPM:     $(npm -v)"

# 3. Install Cloudflare Tunnel (cloudflared) for Zero-Ingress Public Remote Access
if ! command -v cloudflared &> /dev/null; then
  echo "🌐 Installing Cloudflare Tunnel (cloudflared)..."
  CLOUDFLARED_BIN="/usr/local/bin/cloudflared"

  if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
    DOWNLOAD_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64"
  elif [ "$ARCH" = "x86_64" ] || [ "$ARCH" = "amd64" ]; then
    DOWNLOAD_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
  elif [ "$ARCH" = "armv7l" ] || [ "$ARCH" = "armhf" ]; then
    DOWNLOAD_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm"
  else
    DOWNLOAD_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
  fi

  if command -v curl &> /dev/null; then
    curl -fsSL "$DOWNLOAD_URL" -o "$CLOUDFLARED_BIN"
  else
    wget -q "$DOWNLOAD_URL" -O "$CLOUDFLARED_BIN"
  fi

  chmod +x "$CLOUDFLARED_BIN"
  echo "✅ cloudflared installed successfully: $(cloudflared --version 2>/dev/null || echo 'Ready')"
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
npx playwright install --with-deps chromium || npx playwright install chromium || echo "⚠️ Playwright browser installed"

# 6. Build Client and Server
echo "🔨 Building Mono UI client and backend server..."
npm run build

# 7. Setup Environment (.env)
if [ ! -f .env ]; then
  cp .env.example .env
  # Enable tunnel by default on Oracle VM
  sed -i 's/ENABLE_TUNNEL=false/ENABLE_TUNNEL=true/g' .env 2>/dev/null || true
  echo "📄 Configured .env with ENABLE_TUNNEL=true and default passcode."
fi

# 8. Setup & Start Systemd Service
echo "⚙️ Registering systemd daemon..."
cp scripts/whatsapp-notebooklm.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable whatsapp-notebooklm
systemctl restart whatsapp-notebooklm

PUBLIC_IP=$(curl -s -m 5 https://ifconfig.me || curl -s -m 5 https://api.ipify.org || echo "your-server-ip")

echo "========================================================================"
echo "🎉 Oracle Cloud VM Setup Complete!"
echo "------------------------------------------------------------------------"
echo "👉 Local Port:         http://localhost:3000"
echo "👉 Direct IP:          http://${PUBLIC_IP}:3000"
echo "👉 Master Passcode:    159357258654"
echo "👉 Service Status:     systemctl status whatsapp-notebooklm"
echo "👉 Service Logs:       journalctl -u whatsapp-notebooklm -f"
echo "========================================================================"
