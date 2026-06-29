# ✦ ApexPanel — Reseller Management Console for 3x-ui

ApexPanel is a modern, lightweight, Docker-based reseller management system designed for **3x-ui**. It allows server administrators to create reseller accounts, set traffic limits, configure client limitations, and manage client subscriptions dynamically.

Designed with **rich aesthetics**, ApexPanel features a fully responsive, bilingual (English & Persian) Glassmorphic UI, a secure subscription proxy, automated SSL certificate generation/renewal, and self-healing background synchronization.

---

## 🚀 Key Features

* **Reseller Management**:
  * Create, edit, and delete reseller accounts.
  * Define expiration dates, client configuration limits, and traffic limits for each reseller.
  * Control which 3x-ui protocols/inbounds (VMess, VLESS, Trojan, etc.) each reseller is allowed to use.
* **Anti-Overselling Traffic Protection**:
  * Prevents resellers from allocating more traffic to their clients than their total reseller traffic quota.
* **Bilingual UI (EN/FA)**:
  * Sleek, high-performance Glassmorphic interface with full RTL layout support for Persian language.
* **Smart Subscription Proxy**:
  * Generates secure subscription links for clients.
  * When accessed by a VPN client (v2rayNG, Shadowrocket, etc.), it returns raw base64 configs.
  * When accessed via a web browser, it renders a premium, user-friendly HTML information page displaying traffic usage, expiration dates, connection node configurations, QR codes, and client app download links.
* **CLI Manager**:
  * Manage the entire docker-compose stack through a simple command line utility: `apex`.
* **Automated SSL Management**:
  * Full Let's Encrypt / Certbot integration built into the installation script.
* **Transactional Backup & Restore**:
  * Download full database backups or restore them safely with zero locks or WAL journal file corruption.

---

## 🛠 Tech Stack

* **Backend**: FastAPI (Python), SQLAlchemy, SQLite, httpx, Uvicorn.
* **Frontend**: React, TypeScript, Vite, Tailwind CSS, Lucide Icons.
* **Reverse Proxy**: Nginx.
* **Deployment**: Docker & Docker Compose.

---

## 📋 Prerequisites

* A Linux VPS (Ubuntu 20.04+ or Debian 11+ recommended).
* Root privileges (`sudo` access).
* A registered Domain Name pointed to your server's IP address (needed for Let's Encrypt).
* An active **3x-ui** panel installation with an API Key (Bearer Token) generated.

---

## ⚡ Quick Installation

Run the following one-liner command on your server to clone the repository and launch the interactive installer:

```bash
git clone https://github.com/CodeFlowPrime/apex-panel.git && cd apex-panel && chmod +x install.sh && sudo ./install.sh
```

The installer will automatically:
1. Verify system dependencies (Docker & Docker Compose) and install them if missing.
2. Solicit your system configurations (domain, SSL mode, ports, SuperAdmin credentials).
3. Request Let's Encrypt SSL certificates or verify custom cert paths.
4. Build and start the Docker containers.
5. Setup the `/usr/local/bin/apex` command-line shortcut.

---

## 🖥 Command Line Utility (`apex`)

After installation, you can manage the application from anywhere using the `apex` command:

* **Show Status**: `apex status`
* **Start Services**: `apex start`
* **Stop Services**: `apex stop`
* **Restart Services**: `apex restart`
* **Nginx Configuration Reload**: `apex reload`
* **Check Logs**:
  * All logs: `apex logs`
  * Backend logs: `apex logs backend`
  * Frontend logs: `apex logs frontend`
* **Reset SuperAdmin Credentials**:
  * Set username: `apex reset-admin --username new_admin`
  * Set password: `apex reset-admin --password new_password`

---

## 🔒 Production Security Recommendations

* **Secure `.env` file**: The installation script automatically restricts read/write permissions for the `.env` file (`chmod 600`).
* **Strong Secret Key**: Never use the default secret keys in production. Let the installation script generate a secure random hex key.
* **Firewall Configuration**: Ensure that ports `80` and `443` are open on your server for incoming web traffic and Let's Encrypt verification.

---

## 🤝 Contributing

Contributions, bug reports, and pull requests are welcome! Feel free to open an issue or submit a PR on GitHub.

---

## 📄 License

Copyright © 2026. All Rights Reserved.

This software and its source code are proprietary. Unauthorized copying, distribution, or modification of this project, via any medium, is strictly prohibited.
