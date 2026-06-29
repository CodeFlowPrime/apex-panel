#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════
#  ApexPanel — Installation Script
#  Docker-based deployment for 3x-ui integration
# ══════════════════════════════════════════════════════════════════
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; WHITE='\033[1;37m'; GRAY='\033[0;90m'; BOLD='\033[1m'; NC='\033[0m'

info()    { echo -e "${CYAN}[INFO]${NC}  $*"; }
success() { echo -e "${GREEN}[OK]${NC}    $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error()   { echo -e "${RED}[ERR]${NC}   $*"; exit 1; }
banner()  { echo -e "\n${BOLD}${CYAN}══ $* ══${NC}\n"; }

# ── 1. Root Check ─────────────────────────────────────────────────
[[ $EUID -ne 0 ]] && error "Please run this script with root privileges (sudo)."

INSTALL_DIR="$(pwd)"

# ── Banner ─────────────────────────────────────────────────────────
echo -e "  ${BOLD}${CYAN}┌──────────────────────────────────────────────────────────────┐${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}                                                              ${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}${BOLD}${WHITE}                █████╗ ██████╗ ███████╗██╗  ██╗               ${NC}${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}${BOLD}${WHITE}               ██╔══██╗██╔══██╗██╔════╝╚██╗██╔╝               ${NC}${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}${BOLD}${WHITE}               ███████║██████╔╝█████╗   ╚███╔╝                ${NC}${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}${BOLD}${WHITE}               ██╔══██║██╔═══╝ ██╔══╝   ██╔██╗                ${NC}${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}${BOLD}${WHITE}               ██║  ██║██║     ███████╗██╔╝ ██╗               ${NC}${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}${BOLD}${WHITE}               ╚═╝  ╚═╝╚═╝     ╚══════╝╚═╝  ╚═╝               ${NC}${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}                                                              ${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}          ${BOLD}${WHITE}✦ ApexPanel${NC}  ${GRAY}— Reseller Management Console${NC}          ${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}│${NC}           ${GRAY}Docker-based Stack  •  $(date +'%Y-%m-%d %H:%M')${NC}            ${BOLD}${CYAN}│${NC}"
echo -e "  ${BOLD}${CYAN}└──────────────────────────────────────────────────────────────┘${NC}"

# ── 2. Docker & Compose Check / Install ────────────────────────────
banner "Checking Dependencies"

if ! command -v docker &> /dev/null; then
  info "Docker is not installed. Installing Docker now..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
  success "Docker installed successfully."
else
  success "Docker is already installed."
fi

DOCKER_COMPOSE="docker compose"
if ! docker compose version &> /dev/null; then
  if command -v docker-compose &> /dev/null; then
    DOCKER_COMPOSE="docker-compose"
    success "Docker Compose (legacy) is installed."
  else
    info "Docker Compose is not installed. Installing plugin now..."
    apt-get update && apt-get install -y docker-compose-plugin \
      || yum install -y docker-compose-plugin \
      || error "Failed to install docker compose plugin automatically. Please install it manually."
    success "Docker Compose plugin installed."
  fi
else
  success "Docker Compose is already installed."
fi

# ── 3. Solicit User Preferences ──────────────────────────────────
banner "Configuration Options"

# 3.1 Superadmin credentials
read -rp "Set SuperAdmin Username [default: admin]: " sa_user
sa_user=${sa_user:-admin}
read -rsp "Set SuperAdmin Password [default: admin]: " sa_pass
echo ""
sa_pass=${sa_pass:-admin}

# 3.2 Dedicated Subscription Subdomain
read -rp "Do you want to use a Dedicated Subdomain for Subscription Links? [y/N]: " use_dedicated_sub
SUB_DOMAIN=""
if [[ "$use_dedicated_sub" =~ ^[yY]$ ]]; then
  read -rp "Enter Dedicated Subscription Subdomain (e.g., sub.example.com): " sub_domain
  [ -z "$sub_domain" ] && error "Subscription subdomain cannot be empty."
  SUB_DOMAIN=$sub_domain
fi

# 3.3 Protocol/SSL Mode
echo -e "\n${YELLOW}Choose deployment mode:${NC}"
echo "1) HTTP only (Plain, default — ideal behind reverse proxies)"
echo "2) HTTPS with Let's Encrypt (requires domain pointing to this server and ports 80/443 open)"
echo "3) HTTPS with Custom SSL Certificate (requires pre-existing certificate files)"
read -rp "Enter option [1-3, default 1]: " mode_opt
mode_opt=${mode_opt:-1}

DOMAIN=""
CERTBOT_EMAIL=""
SSL_CERT=""
SSL_KEY=""
HTTP_PORT="80"
HTTPS_PORT="443"

if [ "$mode_opt" = "1" ]; then
  MODE="http"
  read -rp "Enter HTTP Port to bind on host [default: 80]: " http_port
  HTTP_PORT=${http_port:-80}

elif [ "$mode_opt" = "2" ]; then
  MODE="letsencrypt"
  read -rp "Enter Domain Name (e.g., panel.example.com): " domain
  [ -z "$domain" ] && error "Domain name cannot be empty for Let's Encrypt."
  [ -n "$SUB_DOMAIN" ] && [ "$SUB_DOMAIN" = "$domain" ] && error "Subscription subdomain must be different from the main domain."
  DOMAIN=$domain
  read -rp "Enter email address for Let's Encrypt alerts: " email
  [ -z "$email" ] && error "Email address cannot be empty for Let's Encrypt."
  CERTBOT_EMAIL=$email

  # ── پیش از اقدام، DNS رو بررسی کن ──────────────────────────────
  info "Checking DNS resolution for ${DOMAIN}..."
  SERVER_IP=$(curl -fsSL https://api.ipify.org 2>/dev/null || curl -fsSL https://ifconfig.me 2>/dev/null || true)
  DOMAIN_IP=$(getent hosts "${DOMAIN}" | awk '{ print $1 }' | head -1 || true)
  if [ -z "$DOMAIN_IP" ]; then
    warn "Could not resolve ${DOMAIN}. Make sure DNS is pointing to this server before continuing."
    read -rp "Continue anyway? [y/N]: " dns_continue
    [[ ! "$dns_continue" =~ ^[yY]$ ]] && error "Aborted by user."
  elif [ -n "$SERVER_IP" ] && [ "$DOMAIN_IP" != "$SERVER_IP" ]; then
    warn "Domain ${DOMAIN} resolves to ${DOMAIN_IP} but this server's IP is ${SERVER_IP}."
    warn "Let's Encrypt will fail if DNS is not pointed correctly."
    read -rp "Continue anyway? [y/N]: " dns_continue
    [[ ! "$dns_continue" =~ ^[yY]$ ]] && error "Aborted by user."
  else
    success "DNS check passed: ${DOMAIN} -> ${DOMAIN_IP}"
  fi

  # ── بررسی پورت 80 باز بودن ────────────────────────────────────
  if ss -tlnp | grep -q ':80 '; then
    warn "Port 80 is already in use. This may interfere with Let's Encrypt certificate issuance."
    read -rp "Continue anyway? [y/N]: " port_continue
    [[ ! "$port_continue" =~ ^[yY]$ ]] && error "Aborted by user."
  fi

elif [ "$mode_opt" = "3" ]; then
  MODE="custom"
  read -rp "Enter Domain Name (e.g., panel.example.com): " domain
  [ -z "$domain" ] && error "Domain name cannot be empty."
  [ -n "$SUB_DOMAIN" ] && [ "$SUB_DOMAIN" = "$domain" ] && error "Subscription subdomain must be different from the main domain."
  DOMAIN=$domain

  while true; do
    read -rp "Enter absolute path to your fullchain certificate file: " cert_path
    if [ -f "$cert_path" ]; then
      SSL_CERT=$cert_path
      break
    fi
    warn "File not found: $cert_path. Please try again."
  done

  while true; do
    read -rp "Enter absolute path to your private key file: " key_path
    if [ -f "$key_path" ]; then
      SSL_KEY=$key_path
      break
    fi
    warn "File not found: $key_path. Please try again."
  done
else
  error "Invalid option selected."
fi

# ── 4. Generate SECRET_KEY & .env ──────────────────────────────────
banner "Writing Environment Configuration"

SECRET_KEY=$(openssl rand -hex 32 2>/dev/null \
  || python3 -c "import secrets; print(secrets.token_hex(32))" 2>/dev/null \
  || echo "change-me-to-a-strong-random-secret-key-12345")

cat << EOF > .env
# ══════════════════════════════════════════════════════════════════
#  ApexPanel — Environment Configuration
# ══════════════════════════════════════════════════════════════════
HTTP_PORT=${HTTP_PORT}
HTTPS_PORT=${HTTPS_PORT}
SECRET_KEY=${SECRET_KEY}

# Database Seeding
SUPERADMIN_USERNAME=${sa_user}
SUPERADMIN_PASSWORD=${sa_pass}

# SSL Parameters
DOMAIN=${DOMAIN}
CERTBOT_EMAIL=${CERTBOT_EMAIL}
SSL_CERT=${SSL_CERT}
SSL_KEY=${SSL_KEY}
STAGING=0
EOF

chmod 600 .env
success ".env file generated."

# ── 5. Generate Nginx Config ──────────────────────────────────────
banner "Generating Nginx Configuration"

if [ "$MODE" = "http" ]; then
  cat << 'EOF' > nginx.conf
server {
    listen 80;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css text/xml application/json application/javascript application/rss+xml application/atom+xml image/svg+xml;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    location /api/ {
        proxy_pass http://backend:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
        proxy_connect_timeout 10s;
        proxy_buffering on;
        proxy_buffer_size 16k;
        proxy_buffers 4 16k;
    }

    location ~ "^/([a-zA-Z0-9_-]+)/([a-fA-F0-9-]{16,36})$" {
        proxy_pass http://backend:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF

  if [ -n "${SUB_DOMAIN}" ]; then
    cat << EOF >> nginx.conf

server {
    listen 80;
    server_name ${SUB_DOMAIN};

    location / {
        proxy_pass http://backend:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
EOF
  fi

elif [ "$MODE" = "letsencrypt" ]; then
  cat << EOF > nginx.conf
server {
    listen 80;
    server_name ${DOMAIN};

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name ${DOMAIN};

    root /usr/share/nginx/html;
    index index.html;

    ssl_certificate     /etc/letsencrypt/live/${DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${DOMAIN}/privkey.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css text/xml application/json application/javascript application/rss+xml application/atom+xml image/svg+xml;

    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    location /api/ {
        proxy_pass http://backend:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
        proxy_connect_timeout 10s;
        proxy_buffering on;
        proxy_buffer_size 16k;
        proxy_buffers 4 16k;
    }

    location ~ "^/([a-zA-Z0-9_-]+)/([a-fA-F0-9-]{16,36})$" {
        proxy_pass http://backend:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 30s;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF

  if [ -n "${SUB_DOMAIN}" ]; then
    cat << EOF >> nginx.conf

server {
    listen 80;
    server_name ${SUB_DOMAIN};

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name ${SUB_DOMAIN};

    ssl_certificate     /etc/letsencrypt/live/${DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${DOMAIN}/privkey.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;

    location / {
        proxy_pass http://backend:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
EOF
  fi

elif [ "$MODE" = "custom" ]; then
  cat << EOF > nginx.conf
server {
    listen 80;
    server_name ${DOMAIN};

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name ${DOMAIN};

    root /usr/share/nginx/html;
    index index.html;

    ssl_certificate     /etc/ssl/apex/cert.pem;
    ssl_certificate_key /etc/ssl/apex/key.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css text/xml application/json application/javascript application/rss+xml application/atom+xml image/svg+xml;

    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        access_log off;
    }

    location /api/ {
        proxy_pass http://backend:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
        proxy_connect_timeout 10s;
        proxy_buffering on;
        proxy_buffer_size 16k;
        proxy_buffers 4 16k;
    }

    location ~ "^/([a-zA-Z0-9_-]+)/([a-fA-F0-9-]{16,36})$" {
        proxy_pass http://backend:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 30s;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF

  if [ -n "${SUB_DOMAIN}" ]; then
    cat << EOF >> nginx.conf

server {
    listen 80;
    server_name ${SUB_DOMAIN};

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name ${SUB_DOMAIN};

    ssl_certificate     /etc/ssl/apex/cert.pem;
    ssl_certificate_key /etc/ssl/apex/key.pem;

    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;

    location / {
        proxy_pass http://backend:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
EOF
  fi
fi

success "nginx.conf generated."

# ── 6. Setup SSL certificates (if applicable) ──────────────────────
if [ "$MODE" = "letsencrypt" ]; then
  banner "Acquiring Let's Encrypt Certificate"

  info "Starting Nginx in HTTP mode temporarily for domain verification..."
  mv nginx.conf nginx.conf.bak
  cat << 'EOF' > nginx.conf
server {
    listen 80;
    server_name _;
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
}
EOF

  $DOCKER_COMPOSE up -d frontend
  info "Waiting for Nginx to be ready..."
  sleep 5

  info "Requesting certificate from Let's Encrypt..."
  CERTBOT_DOMAINS=("-d" "${DOMAIN}")
  if [ -n "${SUB_DOMAIN}" ]; then
    CERTBOT_DOMAINS+=("-d" "${SUB_DOMAIN}")
  fi

  if ! $DOCKER_COMPOSE run --rm -T --entrypoint certbot certbot certonly \
    --non-interactive \
    --webroot \
    --webroot-path=/var/www/certbot \
    --email "${CERTBOT_EMAIL}" \
    --agree-tos \
    --no-eff-email \
    "${CERTBOT_DOMAINS[@]}"; then
    mv nginx.conf.bak nginx.conf
    error "Failed to obtain Let's Encrypt certificate. Check that your domain DNS is correct and ports 80/443 are open."
  fi

  mv nginx.conf.bak nginx.conf
  success "Let's Encrypt SSL configuration complete."

elif [ "$MODE" = "custom" ]; then
  banner "Configuring Custom SSL Certificates"
  mkdir -p ./certs
  cp "$SSL_CERT" ./certs/cert.pem
  cp "$SSL_KEY" ./certs/key.pem
  chmod 644 ./certs/cert.pem ./certs/key.pem
  success "Custom SSL certificate files copied to ./certs/"
fi

# ── 7. Build and Run stack ─────────────────────────────────────────
banner "Launching ApexPanel Stack"

$DOCKER_COMPOSE down --remove-orphans 2>/dev/null || true
$DOCKER_COMPOSE up -d --build
success "Docker containers are up and running."

# ── 8. Wait for backend & seed subdomain ──────────────────────────
if [ -n "${SUB_DOMAIN:-}" ]; then
  info "Waiting for backend to initialize database..."
  for i in {1..40}; do
    if $DOCKER_COMPOSE exec -T backend python3 -c "
import sqlite3, os
db = os.getenv('DATABASE_URL', '').replace('sqlite:///', '')
if not db.startswith('/'):
    db = db.replace('sqlite://', '')
try:
    conn = sqlite3.connect(db)
    c = conn.cursor()
    c.execute(\"SELECT name FROM sqlite_master WHERE type='table' AND name='settings'\")
    if c.fetchone():
        c.execute('SELECT id FROM settings LIMIT 1')
        if c.fetchone():
            c.execute('UPDATE settings SET subscription_client_domain = ? WHERE id = 1', ('${SUB_DOMAIN}',))
            conn.commit()
            print('SUCCESS')
    conn.close()
except Exception as e:
    print(f'WAIT:{e}')
" 2>/dev/null | grep -q "SUCCESS"; then
      success "Configured dedicated subscription subdomain: ${SUB_DOMAIN}"
      break
    fi
    sleep 2
  done
fi

# ── 9. Install CLI Manager ─────────────────────────────────────────
banner "Installing Management CLI Tool"
info "Setting up /usr/local/bin/apex ..."

cp "${INSTALL_DIR}/apex.sh" /usr/local/bin/apex
sed -i "s|APEX_DIR_PLACEHOLDER|${INSTALL_DIR}|g" /usr/local/bin/apex
chmod +x /usr/local/bin/apex

success "CLI command shortcut installed."

# ── 10. Print Success Banner ───────────────────────────────────────
banner "Setup Complete!"

SCHEME="http"
[ "$MODE" != "http" ] && SCHEME="https"

ACCESS_PORT=""
if [ "$MODE" = "http" ] && [ "$HTTP_PORT" != "80" ]; then
  ACCESS_PORT=":${HTTP_PORT}"
elif [ "$MODE" != "http" ] && [ "$HTTPS_PORT" != "443" ]; then
  ACCESS_PORT=":${HTTPS_PORT}"
fi

ACCESS_HOST=${DOMAIN:-"YOUR_SERVER_IP"}

echo -e "  Access URL:  ${BOLD}${GREEN}${SCHEME}://${ACCESS_HOST}${ACCESS_PORT}${NC}"
echo -e "  Username:    ${BOLD}${sa_user}${NC}"
echo -e "  Password:    ${BOLD}${sa_pass}${NC}"
echo ""
echo -e "  You can manage this panel at any time by running: ${BOLD}${GREEN}apex${NC}"
echo "======================================================================"
echo ""
