#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════
#  ApexPanel — Command Line Management Tool
# ══════════════════════════════════════════════════════════════════
set -euo pipefail

# Directory where ApexPanel is installed (substituted by install.sh)
APEX_DIR="APEX_DIR_PLACEHOLDER"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'
WHITE='\033[1;37m'; GRAY='\033[0;90m'

# Helpers
info()    { echo -e "  ${CYAN}ℹ️  ${NC} $*"; }
success() { echo -e "  ${GREEN}✨ ${NC} ${BOLD}$*${NC}"; }
warn()    { echo -e "  ${YELLOW}⚠️  ${NC} $*"; }
error()   { echo -e "  ${RED}💥 ${NC} ${BOLD}$*${NC}"; }

# Ensure we run from the install dir
cd "${APEX_DIR}"

# Check Docker Compose binary
DOCKER_COMPOSE="docker compose"
if ! command -v docker compose &> /dev/null; then
  if command -v docker-compose &> /dev/null; then
    DOCKER_COMPOSE="docker-compose"
  else
    error "Docker Compose is not installed on this system."
    exit 1
  fi
fi

# Print status helper
show_status() {
  local backend_status="${RED}● Stopped${NC}"
  local frontend_status="${RED}● Stopped${NC}"
  
  if $DOCKER_COMPOSE ps 2>/dev/null | grep -q "apexpanel-backend.*Up"; then
    backend_status="${GREEN}● Running${NC}"
  elif $DOCKER_COMPOSE ps 2>/dev/null | grep -q "apexpanel-backend"; then
    backend_status="${YELLOW}● Starting/Exited${NC}"
  fi
  
  if $DOCKER_COMPOSE ps 2>/dev/null | grep -q "apexpanel-frontend.*Up"; then
    frontend_status="${GREEN}● Running${NC}"
  elif $DOCKER_COMPOSE ps 2>/dev/null | grep -q "apexpanel-frontend"; then
    frontend_status="${YELLOW}● Starting/Exited${NC}"
  fi

  echo -e "  ${BOLD}${GRAY}SYSTEM STATUS:${NC}"
  echo -e "  ⚙️  Backend Service  : $backend_status"
  echo -e "  🌐 Frontend Nginx    : $frontend_status"
  echo ""
}

# Menu Actions
action_reload_nginx() {
  local mode="http"
  local domain=""

  if [ -f .env ]; then
    domain=$(grep -E "^DOMAIN=" .env | cut -d'=' -f2- | tr -d '\r' | tr -d '"' | tr -d "'" | xargs 2>/dev/null || echo "")
  fi

  if [ -f nginx.conf ]; then
    if grep -q "ssl_certificate.*/etc/letsencrypt/" nginx.conf; then
      mode="letsencrypt"
    elif grep -q "ssl_certificate.*/etc/ssl/apex/" nginx.conf; then
      mode="custom"
    fi
  fi

  if [ -z "$domain" ]; then
    mode="http"
  fi

  info "Regenerating Nginx configuration (mode: ${mode}, domain: ${domain})..."
  write_nginx_config "${mode}" "${domain}"
  
  if $DOCKER_COMPOSE ps | grep -q "apexpanel-frontend.*Up" 2>/dev/null; then
    info "Reloading Nginx configuration inside frontend container..."
    $DOCKER_COMPOSE exec frontend nginx -s reload || $DOCKER_COMPOSE restart frontend
  fi
}

action_start() {
  action_reload_nginx
  info "Starting ApexPanel containers..."
  $DOCKER_COMPOSE up -d
  success "Panel started."
}

action_stop() {
  info "Stopping ApexPanel containers..."
  $DOCKER_COMPOSE stop
  success "Panel stopped."
}

action_restart() {
  action_reload_nginx
  info "Restarting ApexPanel containers..."
  $DOCKER_COMPOSE restart
  success "Panel restarted."
}

action_logs() {
  info "Press Ctrl+C to exit logs view."
  $DOCKER_COMPOSE logs -f
}

action_reset_credentials() {
  echo -e "\n${BOLD}${CYAN}══ Reset SuperAdmin Credentials ══${NC}"
  read -rp "Enter new SuperAdmin Username (leave blank to keep current): " new_user
  read -rp "Enter new SuperAdmin Password (leave blank to keep current): " new_pass

  if [ -z "${new_user// /}" ] && [ -z "${new_pass// /}" ]; then
    warn "No credentials provided. Aborted."
    return
  fi

  ARGS=""
  [ -n "${new_user// /}" ] && ARGS="${ARGS} --username ${new_user}"
  [ -n "${new_pass// /}" ] && ARGS="${ARGS} --password ${new_pass}"

  info "Updating database..."
  # Check if backend container is running
  if $DOCKER_COMPOSE ps | grep -q "apexpanel-backend.*Up"; then
    $DOCKER_COMPOSE exec backend python -m app.db.reset_admin ${ARGS}
  else
    # Run in temp container if stopped
    $DOCKER_COMPOSE run --rm backend python -m app.db.reset_admin ${ARGS}
  fi
}

action_update() {
  echo -e "\n${BOLD}${CYAN}══ Update ApexPanel ══${NC}"
  warn "This will pull the latest code and rebuild the containers. Data will NOT be lost."
  read -rp "Continue? [y/N]: " confirm
  if [[ ! "$confirm" =~ ^[yY]$ ]]; then
    info "Cancelled."
    return
  fi

  info "Fetching latest code from Git..."
  # Add repository to safe directories to prevent "dubious ownership" errors when running as root
  git config --global --add safe.directory "${APEX_DIR}" 2>/dev/null || true
  git pull
  info "Rebuilding and restarting stack..."
  $DOCKER_COMPOSE up -d --build
  success "ApexPanel updated successfully."
}

# Dynamic Nginx Config Writer
write_nginx_config() {
  local mode=$1
  local domain=$2

  # Query DB settings
  local sub_domain="_"

  # Read DB settings
  # Read dedicated subdomain from running backend container (DB is in Docker volume)
  if $DOCKER_COMPOSE ps | grep -q "apexpanel-backend.*Up" 2>/dev/null; then
    sub_domain=$($DOCKER_COMPOSE exec -T backend python3 -c "
import sqlite3, os
db = os.getenv('DATABASE_URL', '').replace('sqlite:///', '')
if not db.startswith('/'):
    db = db.replace('sqlite://', '')
try:
    conn = sqlite3.connect(db)
    c = conn.cursor()
    c.execute(\"SELECT name FROM sqlite_master WHERE type='table' AND name='settings'\")
    if c.fetchone():
        c.execute('SELECT subscription_client_domain FROM settings LIMIT 1')
        r = c.fetchone()
        if r and r[0]:
            print(r[0].strip())
        else:
            print('_')
    else:
        print('_')
    conn.close()
except Exception:
    print('_')
" 2>/dev/null || echo "_")
  fi

  if [ "$mode" = "http" ]; then
    cat << EOF > nginx.conf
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

    if [ "$sub_domain" != "_" ] && [ -n "$sub_domain" ]; then
      cat << EOF >> nginx.conf

server {
    listen 80;
    server_name ${sub_domain};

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

  elif [ "$mode" = "letsencrypt" ]; then
    cat << EOF > nginx.conf
server {
    listen 80;
    server_name ${domain};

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
    server_name ${domain};

    root /usr/share/nginx/html;
    index index.html;

    ssl_certificate     /etc/letsencrypt/live/${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${domain}/privkey.pem;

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

    if [ "$sub_domain" != "_" ] && [ -n "$sub_domain" ]; then
      cat << EOF >> nginx.conf

server {
    listen 80;
    server_name ${sub_domain};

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
    server_name ${sub_domain};

    ssl_certificate     /etc/letsencrypt/live/${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${domain}/privkey.pem;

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

  elif [ "$mode" = "custom" ]; then
    cat << EOF > nginx.conf
server {
    listen 80;
    server_name ${domain};

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name ${domain};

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

    if [ "$sub_domain" != "_" ] && [ -n "$sub_domain" ]; then
      cat << EOF >> nginx.conf

server {
    listen 80;
    server_name ${sub_domain};

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name ${sub_domain};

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
}

action_change_protocol() {
  echo -e "\n${BOLD}${CYAN}══ Switch Protocol & Port ══${NC}"
  echo "1. HTTP (Plain text, default)"
  echo "2. HTTPS (Let's Encrypt)"
  echo "3. HTTPS (Custom Certificate)"
  read -rp "Choose option [1-3]: " proto_opt

  if [ "$proto_opt" = "1" ]; then
    read -rp "Enter HTTP Port [default 80]: " http_port
    http_port=${http_port:-80}
    
    # Update env
    sed -i "s/^HTTP_PORT=.*/HTTP_PORT=${http_port}/" .env || echo "HTTP_PORT=${http_port}" >> .env
    
    # Write config
    write_nginx_config "http" ""
    
    info "Re-starting stack..."
    $DOCKER_COMPOSE up -d
    success "Switched to HTTP on port ${http_port}."

  elif [ "$proto_opt" = "2" ]; then
    read -rp "Enter Domain Name (e.g. panel.example.com): " domain
    read -rp "Enter Email for Let's Encrypt notifications: " email
    
    if [ -z "$domain" ] || [ -z "$email" ]; then
      error "Domain and Email are required for Let's Encrypt."
      return
    fi

    # Update env
    sed -i "s/^DOMAIN=.*/DOMAIN=${domain}/" .env || echo "DOMAIN=${domain}" >> .env
    sed -i "s/^CERTBOT_EMAIL=.*/CERTBOT_EMAIL=${email}/" .env || echo "CERTBOT_EMAIL=${email}" >> .env

    # Run temporary HTTP configuration to fetch certificate
    write_nginx_config "http" ""
    $DOCKER_COMPOSE up -d
    
    info "Requesting Let's Encrypt Certificate..."
    $DOCKER_COMPOSE run --rm -T --entrypoint certbot certbot certonly \
      --non-interactive \
      --webroot \
      --webroot-path=/var/www/certbot \
      --email "${email}" \
      --agree-tos \
      --no-eff-email \
      -d "${domain}"

    # Setup TLS config inside certbot volume if needed
    CERT_VOL=$(docker volume inspect apexpanel_certbot_certs --format '{{.Mountpoint}}' 2>/dev/null || true)
    if [ -n "$CERT_VOL" ]; then
      if [ ! -f "${CERT_VOL}/options-ssl-nginx.conf" ]; then
        curl -fsSL https://raw.githubusercontent.com/certbot/certbot/master/certbot-nginx/certbot_nginx/_internal/tls_configs/options-ssl-nginx.conf -o "${CERT_VOL}/options-ssl-nginx.conf" 2>/dev/null || true
      fi
      if [ ! -f "${CERT_VOL}/ssl-dhparams.pem" ]; then
        curl -fsSL https://raw.githubusercontent.com/certbot/certbot/master/certbot/certbot/ssl-dhparams.pem -o "${CERT_VOL}/ssl-dhparams.pem" 2>/dev/null || true
      fi
    fi

    # Rewrite Nginx config with HTTPS
    write_nginx_config "letsencrypt" "${domain}"
    $DOCKER_COMPOSE restart frontend
    success "Switched to Let's Encrypt HTTPS."

  elif [ "$proto_opt" = "3" ]; then
    read -rp "Enter Domain Name (e.g. panel.example.com): " domain
    read -rp "Enter Absolute path to your certificate file (.crt or fullchain.pem): " cert_path
    read -rp "Enter Absolute path to your private key file (.key or privkey.pem): " key_path

    if [ -z "$domain" ] || [ ! -f "$cert_path" ] || [ ! -f "$key_path" ]; then
      error "Invalid input. Check domain and verify file paths exist."
      return
    fi

    mkdir -p ./certs
    cp "$cert_path" ./certs/cert.pem
    cp "$key_path" ./certs/key.pem
    chmod 644 ./certs/cert.pem ./certs/key.pem

    # Update env
    sed -i "s/^DOMAIN=.*/DOMAIN=${domain}/" .env || echo "DOMAIN=${domain}" >> .env
    
    # Write custom Nginx config
    write_nginx_config "custom" "${domain}"
    
    $DOCKER_COMPOSE restart frontend
    success "Switched to Custom SSL HTTPS."
  else
    error "Invalid selection."
  fi
}

action_renew_ssl() {
  echo -e "\n${BOLD}${CYAN}══ Renew SSL Certificates ══${NC}"

  local mode="http"
  local domain=""
  local certbot_email=""
  local sub_domain=""

  if [ -f .env ]; then
    domain=$(grep -E "^DOMAIN=" .env | cut -d'=' -f2- | tr -d '\r' | tr -d '"' | tr -d "'" | xargs 2>/dev/null || echo "")
    certbot_email=$(grep -E "^CERTBOT_EMAIL=" .env | cut -d'=' -f2- | tr -d '\r' | tr -d '"' | tr -d "'" | xargs 2>/dev/null || echo "")
  fi

  if [ -f nginx.conf ]; then
    if grep -q "ssl_certificate.*/etc/letsencrypt/" nginx.conf; then
      mode="letsencrypt"
    elif grep -q "ssl_certificate.*/etc/ssl/apex/" nginx.conf; then
      mode="custom"
    fi
  fi

  if [ "$mode" != "letsencrypt" ]; then
    warn "SSL renewal only applies to Let's Encrypt certificates."
    warn "Current mode: ${mode}. Nothing to renew."
    return
  fi

  if [ -z "$domain" ] || [ -z "$certbot_email" ]; then
    error "DOMAIN and CERTBOT_EMAIL must be set in .env to renew certificates."
    return
  fi

  # Read dedicated subdomain from running backend container (DB is in Docker volume)
  if $DOCKER_COMPOSE ps | grep -q "apexpanel-backend.*Up" 2>/dev/null; then
    sub_domain=$($DOCKER_COMPOSE exec -T backend python3 -c "
import sqlite3, os
db = os.getenv('DATABASE_URL', '').replace('sqlite:///', '')
if not db.startswith('/'):
    db = db.replace('sqlite://', '')
try:
    conn = sqlite3.connect(db)
    c = conn.cursor()
    c.execute(\"SELECT name FROM sqlite_master WHERE type='table' AND name='settings'\")
    if c.fetchone():
        c.execute('SELECT subscription_client_domain FROM settings LIMIT 1')
        r = c.fetchone()
        if r and r[0]:
            print(r[0].strip())
        else:
            print('')
    else:
        print('')
    conn.close()
except Exception:
    print('')
" 2>/dev/null || echo "")
  fi

  info "Building certificate renewal request..."
  CERTBOT_DOMAINS=("-d" "${domain}")
  if [ -n "${sub_domain}" ]; then
    CERTBOT_DOMAINS+=("-d" "${sub_domain}")
    info "Including dedicated subscription subdomain: ${sub_domain}"
  fi

  # Start nginx temp HTTP mode for challenge
  info "Starting temporary HTTP server for ACME challenge..."
  mv nginx.conf nginx.conf.bak
  cat << 'TMPEOF' > nginx.conf
server {
    listen 80;
    server_name _;
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
}
TMPEOF
  $DOCKER_COMPOSE exec frontend nginx -s reload 2>/dev/null || $DOCKER_COMPOSE restart frontend
  sleep 2

  info "Requesting/renewing certificate from Let's Encrypt..."
  $DOCKER_COMPOSE run --rm -T --entrypoint certbot certbot certonly \
    --non-interactive \
    --webroot \
    --webroot-path=/var/www/certbot \
    --email "${certbot_email}" \
    --agree-tos \
    --no-eff-email \
    --expand \
    "${CERTBOT_DOMAINS[@]}"

  # Restore full config
  mv nginx.conf.bak nginx.conf

  info "Reloading Nginx with renewed certificates..."
  if $DOCKER_COMPOSE ps | grep -q "apexpanel-frontend.*Up" 2>/dev/null; then
    $DOCKER_COMPOSE exec frontend nginx -s reload || $DOCKER_COMPOSE restart frontend
  fi

  success "SSL certificates renewed successfully!"
}

action_uninstall() {
  echo -e "\n${BOLD}${RED}══ Uninstall ApexPanel ══${NC}"
  warn "WARNING: This will completely destroy all containers, data volumes, and databases!"
  read -rp "Type 'UNINSTALL' to confirm: " confirm
  if [ "$confirm" != "UNINSTALL" ]; then
    info "Uninstall aborted."
    return
  fi

  info "Stopping and removing Docker resources..."
  $DOCKER_COMPOSE down -v
  
  info "Removing CLI manager shortcut..."
  rm -f /usr/local/bin/apex
  
  success "ApexPanel has been completely uninstalled."
  exit 0
}

# Main CLI Interface
show_menu() {
  clear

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
  echo ""
  show_status

  # ── Control Section ──────────────────────────────────────────
  echo -e "  ${BOLD}${WHITE}┌─ ${CYAN}▶ Control${NC} ${WHITE}────────────────────────────────────────────────┐${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}                                                            ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}    ${GREEN}[1]${NC}  ${BOLD}Start Panel${NC}         ${GREEN}[2]${NC}  ${BOLD}Stop Panel${NC}                ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}    ${GREEN}[3]${NC}  ${BOLD}Restart Panel${NC}       ${GREEN}[4]${NC}  ${BOLD}View Live Logs${NC}            ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}    ${GREEN}[5]${NC}  ${BOLD}Refresh Status${NC}                                     ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}                                                            ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}└────────────────────────────────────────────────────────────┘${NC}"
  echo ""

  # ── Maintenance Section ──────────────────────────────────────
  echo -e "  ${BOLD}${WHITE}┌─ ${YELLOW}⚙ Maintenance${NC} ${WHITE}────────────────────────────────────────────┐${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}                                                            ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}    ${GREEN}[6]${NC}  ${BOLD}Reset Admin Credentials${NC}    ${GREEN}[7]${NC}  ${BOLD}Switch Protocol${NC}    ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}    ${GREEN}[8]${NC}  ${BOLD}Renew SSL Certificates${NC}     ${GREEN}[9]${NC}  ${BOLD}Update Panel${NC}       ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}    ${GREEN}[10]${NC} ${BOLD}Uninstall ApexPanel${NC}                                ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}                                                            ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}└────────────────────────────────────────────────────────────┘${NC}"
  echo ""

  # ── Exit ────────────────────────────────────────────────────
  echo -e "  ${BOLD}${WHITE}┌─ ${RED}⏻ Exit${NC} ${WHITE}───────────────────────────────────────────────────┐${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}                                                            ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}    ${RED}[0]${NC}  ${BOLD}Exit Manager${NC}                                       ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}│${NC}                                                            ${BOLD}${WHITE}│${NC}"
  echo -e "  ${BOLD}${WHITE}└────────────────────────────────────────────────────────────┘${NC}"
  echo ""
  echo -ne "  ${CYAN}▸${NC} ${BOLD}Select an option${NC} ${GRAY}[0-10]${NC}: "
  read -r selection

  case $selection in
    1) echo; action_start; echo && read -rp "  Press Enter to continue..." tmp; show_menu ;;
    2) echo; action_stop; echo && read -rp "  Press Enter to continue..." tmp; show_menu ;;
    3) echo; action_restart; echo && read -rp "  Press Enter to continue..." tmp; show_menu ;;
    4) echo; action_logs; show_menu ;;
    5) show_menu ;;
    6) action_reset_credentials; echo && read -rp "  Press Enter to continue..." tmp; show_menu ;;
    7) action_change_protocol; echo && read -rp "  Press Enter to continue..." tmp; show_menu ;;
    8) echo; action_renew_ssl; echo && read -rp "  Press Enter to continue..." tmp; show_menu ;;
    9) action_update; echo && read -rp "  Press Enter to continue..." tmp; show_menu ;;
    10) action_uninstall ;;
    0) exit 0 ;;
    *) error "Invalid selection"; sleep 1; show_menu ;;
  esac
}

# --- Command Line Interface Argument Router ---
if [ $# -gt 0 ]; then
  case "$1" in
    start)
      action_start
      ;;
    stop)
      action_stop
      ;;
    restart)
      action_restart
      ;;
    logs)
      if [ $# -eq 2 ]; then
        info "Press Ctrl+C to exit logs view."
        $DOCKER_COMPOSE logs -f "$2"
      else
        action_logs
      fi
      ;;
    reload)
      action_reload_nginx
      ;;
    update)
      action_update
      ;;
    reset-admin)
      shift
      ARGS=""
      while [ $# -gt 0 ]; do
        case "$1" in
          --username)
            if [ -n "${2:-}" ]; then
              ARGS="${ARGS} --username $2"
              shift 2
            else
              error "Missing value for --username"
              exit 1
            fi
            ;;
          --password)
            if [ -n "${2:-}" ]; then
              ARGS="${ARGS} --password $2"
              shift 2
            else
              error "Missing value for --password"
              exit 1
            fi
            ;;
          *)
            error "Unknown parameter $1"
            exit 1
            ;;
        esac
      done
      
      if [ -z "$ARGS" ]; then
        error "Please specify --username and/or --password"
        exit 1
      fi

      info "Updating database..."
      if $DOCKER_COMPOSE ps | grep -q "apexpanel-backend.*Up"; then
        $DOCKER_COMPOSE exec backend python -m app.db.reset_admin ${ARGS}
      else
        $DOCKER_COMPOSE run --rm backend python -m app.db.reset_admin ${ARGS}
      fi
      ;;
    uninstall)
      action_uninstall
      ;;
    *)
      echo -e "${RED}Error: Unknown command '$1'${NC}"
      echo "Usage: apex [start|stop|restart|logs|reload|update|reset-admin|uninstall]"
      exit 1
      ;;
  esac
else
  # Run interactive menu
  show_menu
fi
