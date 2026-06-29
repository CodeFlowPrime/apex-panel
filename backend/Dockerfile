# ─── Build Stage ───────────────────────────────────────────────
FROM python:3.11-slim AS builder

WORKDIR /build

# Install build deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --upgrade pip && \
    pip install --no-cache-dir --prefix=/install -r requirements.txt

# ─── Runtime Stage ─────────────────────────────────────────────
FROM python:3.11-slim AS runtime

# Create non-root user
RUN groupadd -r apexpanel && useradd -r -g apexpanel apexpanel

WORKDIR /app

# Copy installed packages from builder
COPY --from=builder /install /usr/local

# Copy app source
COPY --chown=apexpanel:apexpanel app/ ./app/

# Create data directory for SQLite DB
RUN mkdir -p /data && chown apexpanel:apexpanel /data

# Run as root to allow writing to host-mounted SQLite volume and .env file
# USER apexpanel

# SQLite DB will be stored in /data (mounted as volume)
ENV DATABASE_URL="sqlite:////data/apex_panel.db"
ENV SECRET_KEY="change-me-to-a-strong-random-secret"
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/')" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
