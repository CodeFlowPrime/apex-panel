import logging
import os
import asyncio
from datetime import datetime
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import engine, Base, SessionLocal
from app.db.models import Reseller, Settings, ClientMapping
from app.core.security import get_password_hash
from app.api import auth, admin, reseller, sub_proxy
from app.services.xui_client import XUIClient
from app.services.sync_service import sync_single_client, sync_reseller_clients_task, BATCH_SYNC_DELAY

# Setup logs
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize database tables
Base.metadata.create_all(bind=engine)

def upgrade_db_schema():
    import sqlite3
    db_url = settings.DATABASE_URL
    if db_url.startswith("sqlite:///"):
        db_path = db_url.replace("sqlite:///", "")
        conn = None
        try:
            conn = sqlite3.connect(db_path)
            cursor = conn.cursor()
            
            # Read current schema version
            cursor.execute("PRAGMA user_version")
            current_version = cursor.fetchone()[0]
            logger.info(f"Current SQLite database schema version: {current_version}")
            
            if current_version < 1:
                cursor.execute("PRAGMA user_version = 1")
                conn.commit()
                current_version = 1
                logger.info("Database schema version initialized to 1")

            if current_version == 1:
                logger.info("Running database migration Version 1 -> Version 2...")
                cursor.execute("BEGIN TRANSACTION")
                try:
                    cursor.execute("PRAGMA table_info(settings)")
                    columns = [info[1] for info in cursor.fetchall()]
                    new_settings_cols = [
                        ("http_port", "INTEGER DEFAULT 80"),
                        ("https_port", "INTEGER DEFAULT 443"),
                        ("secret_key", "TEXT DEFAULT ''"),
                        ("domain", "TEXT DEFAULT ''"),
                        ("certbot_email", "TEXT DEFAULT ''"),
                        ("ssl_cert", "TEXT DEFAULT ''"),
                        ("ssl_key", "TEXT DEFAULT ''"),
                        ("staging", "BOOLEAN DEFAULT 0"),
                        ("subscription_client_domain", "TEXT DEFAULT ''")
                    ]
                    for col_name, col_type in new_settings_cols:
                        if col_name not in columns:
                            cursor.execute(f"ALTER TABLE settings ADD COLUMN {col_name} {col_type}")
                    cursor.execute("PRAGMA user_version = 2")
                    cursor.execute("COMMIT")
                    current_version = 2
                    logger.info("Database migration to Version 2 successful!")
                except Exception as ex:
                    cursor.execute("ROLLBACK")
                    logger.error(f"Failed to migrate database to Version 2: {ex}")
                    raise ex

            if current_version == 2:
                logger.info("Running database migration Version 2 -> Version 3...")
                cursor.execute("BEGIN TRANSACTION")
                try:
                    cursor.execute("PRAGMA table_info(client_mappings)")
                    columns = [info[1] for info in cursor.fetchall()]
                    new_mappings_cols = [
                        ("is_enabled", "BOOLEAN DEFAULT 1"),
                        ("sync_status", "TEXT DEFAULT 'SYNCED'"),
                        ("sync_error", "TEXT DEFAULT NULL"),
                        ("sync_error_code", "TEXT DEFAULT NULL")
                    ]
                    for col_name, col_type in new_mappings_cols:
                        if col_name not in columns:
                            cursor.execute(f"ALTER TABLE client_mappings ADD COLUMN {col_name} {col_type}")
                    cursor.execute("PRAGMA user_version = 3")
                    cursor.execute("COMMIT")
                    current_version = 3
                    logger.info("Database migration to Version 3 successful!")
                except Exception as ex:
                    cursor.execute("ROLLBACK")
                    logger.error(f"Failed to migrate database to Version 3: {ex}")
                    raise ex

        except Exception as e:
            logger.error(f"Global error during database migration: {e}")
        finally:
            if conn:
                conn.close()

upgrade_db_schema()

# Seed default SuperAdmin user and Settings if database is empty
def seed_database():
    db = SessionLocal()
    try:
        # 1. Seed default SuperAdmin
        superadmin = db.query(Reseller).filter(Reseller.is_superadmin == True).first()
        if not superadmin:
            logger.info("No SuperAdmin found. Seeding default SuperAdmin user...")
            username = os.getenv("SUPERADMIN_USERNAME", "admin")
            password = os.getenv("SUPERADMIN_PASSWORD", "admin")
            hashed_pwd = get_password_hash(password)
            admin_user = Reseller(
                username=username,
                hashed_password=hashed_pwd,
                is_active=True,
                is_superadmin=True,
                traffic_limit=0,
                client_limit=0,
                inbound_ids=""
            )
            db.add(admin_user)
            db.commit()
            logger.info(f"Default SuperAdmin seeded successfully! (Username: {username})")
            
        # 2. Seed default Settings
        system_settings = db.query(Settings).first()
        if not system_settings:
            logger.info("No system settings found. Seeding default Settings...")
            default_settings = Settings(
                panel_url="",
                api_token="",
                system_name="ApexPanel",
                subscription_domain="",
                subscription_client_domain="",
                http_port=int(os.getenv("HTTP_PORT", "80")),
                https_port=int(os.getenv("HTTPS_PORT", "443")),
                secret_key=os.getenv("SECRET_KEY", ""),
                domain=os.getenv("DOMAIN", ""),
                certbot_email=os.getenv("CERTBOT_EMAIL", ""),
                ssl_cert=os.getenv("SSL_CERT", ""),
                ssl_key=os.getenv("SSL_KEY", ""),
                staging=os.getenv("STAGING", "0") == "1"
            )
            db.add(default_settings)
            db.commit()
            logger.info("Default Settings seeded successfully!")
            
    except Exception as e:
        logger.error(f"Error seeding database: {e}")
        db.rollback()
    finally:
        db.close()

seed_database()

# Create FastAPI app
app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json"
)

# Configure CORS
# Allow all origins for local development, customize for production
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"https?://.*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(auth.router, prefix=f"{settings.API_V1_STR}/auth", tags=["auth"])
app.include_router(admin.router, prefix=f"{settings.API_V1_STR}/admin", tags=["admin"])
app.include_router(reseller.router, prefix=f"{settings.API_V1_STR}/reseller", tags=["reseller"])
app.include_router(sub_proxy.router, prefix="/sub", tags=["subscription-proxy"])

@app.get("/logo.png")
async def get_logo():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    project_dir = os.path.dirname(base_dir)
    paths = [
        os.path.join(project_dir, "frontend", "public", "logo.png"),
        os.path.join(project_dir, "frontend", "dist", "logo.png"),
        os.path.join(base_dir, "logo.png"),
    ]
    for path in paths:
        if os.path.exists(path):
            return FileResponse(path, media_type="image/png")
    raise HTTPException(status_code=404, detail="Logo not found")

@app.get("/{custom_path}/{sub_id}")
async def dynamic_sub_proxy(
    custom_path: str,
    sub_id: str,
    request: Request
):
    db = SessionLocal()
    try:
        settings_obj = db.query(Settings).first()
        configured_path = settings_obj.subscription_path if settings_obj and settings_obj.subscription_path else "sub"
        
        if custom_path == configured_path:
            return await sub_proxy.proxy_subscription(sub_id, request, db)
        else:
            raise HTTPException(status_code=404, detail="Not found")
    finally:
        db.close()

async def reconciliation_loop():
    """
    Periodic background job running every 5 minutes.
    Performs reseller expiration checks, traffic audits, and self-healing reconciliation.
    """
    logger.info("Starting periodic reconciliation background runner...")
    while True:
        try:
            await asyncio.sleep(300)  # Run every 5 minutes
            logger.info("Executing periodic reconciliation audit...")
            
            db = SessionLocal()
            try:
                settings_obj = db.query(Settings).first()
                if not settings_obj or not settings_obj.panel_url or not settings_obj.api_token:
                    logger.warning("Reconciliation skipped: Settings not configured yet.")
                    continue
                    
                xui = XUIClient(settings_obj.panel_url, settings_obj.api_token)
                try:
                    resellers = db.query(Reseller).filter(Reseller.is_superadmin == False).all()
                    
                    # Fetch all clients once to avoid N+1 API calls and potential rate limits
                    xui_clients = await xui.get_clients()
                    xui_clients_by_email = {c.get("email"): c for c in xui_clients if c.get("email")}
                    
                    # 1. Audit resellers and their clients
                    db_changed = False
                    for r in resellers:
                        expired = r.expiry_date and r.expiry_date < datetime.utcnow()
                        traffic_exceeded = False
                        
                        mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == r.id).all()
                        
                        # Calculate traffic used locally using the single fetched clients list
                        if r.traffic_limit > 0:
                            archived = r.archived_traffic if r.archived_traffic else 0
                            current_used = sum(
                                (xui_clients_by_email.get(m.client_email, {}).get("traffic", {}).get("up", 0) +
                                 xui_clients_by_email.get(m.client_email, {}).get("traffic", {}).get("down", 0)
                                 if xui_clients_by_email.get(m.client_email, {}).get("traffic")
                                 else (xui_clients_by_email.get(m.client_email, {}).get("totalUsed", 0)
                                       if "totalUsed" in xui_clients_by_email.get(m.client_email, {})
                                       else xui_clients_by_email.get(m.client_email, {}).get("usedTraffic", 0)))
                                for m in mappings
                            )
                            used_traffic = current_used + archived
                            if used_traffic >= r.traffic_limit:
                                traffic_exceeded = True
                                
                        should_be_active = r.is_active and not expired and not traffic_exceeded
                        
                        # Verify actual state of each client on 3x-ui against desired state
                        for m in mappings:
                            xui_c = xui_clients_by_email.get(m.client_email)
                            desired_enable = should_be_active and m.is_enabled
                            
                            if xui_c:
                                current_enable = bool(xui_c.get("enable", True))
                                if current_enable != desired_enable:
                                    logger.info(f"Reconciliation: Client {m.client_email} state mismatch (current: {current_enable}, desired: {desired_enable}). Marking for sync.")
                                    m.sync_status = "PENDING"
                                    db_changed = True
                            else:
                                if m.sync_status != "PENDING":
                                    logger.info(f"Reconciliation: Client {m.client_email} not found on panel. Marking for sync.")
                                    m.sync_status = "PENDING"
                                    db_changed = True
                                    
                    if db_changed:
                        db.commit()
                        
                    # 2. Heal orphan out-of-sync clients
                    pending_mappings = db.query(ClientMapping).filter(ClientMapping.sync_status != "SYNCED").all()
                    for pm in pending_mappings:
                        logger.info(f"Reconciliation: Syncing client {pm.client_email} (status: {pm.sync_status})")
                        asyncio.create_task(sync_single_client(pm.id, "sync"))
                        await asyncio.sleep(BATCH_SYNC_DELAY) # Safety delay
                        
                    # 3. Clean up old audit logs (>30 days) and old background jobs (>7 days)
                    from app.db.models import AuditLog, BackgroundJob
                    from datetime import timedelta
                    thirty_days_ago = datetime.utcnow() - timedelta(days=30)
                    seven_days_ago = datetime.utcnow() - timedelta(days=7)

                    db.query(AuditLog).filter(AuditLog.timestamp < thirty_days_ago).delete(synchronize_session=False)
                    db.query(BackgroundJob).filter(
                        BackgroundJob.created_at < seven_days_ago,
                        BackgroundJob.status.in_(["COMPLETED", "FAILED"])
                    ).delete(synchronize_session=False)
                    db.commit()
                        
                finally:
                    await xui.close()
            except Exception as e:
                logger.error(f"Error in reconciliation loop db operation: {e}")
            finally:
                db.close()
                
        except asyncio.CancelledError:
            logger.info("Reconciliation loop cancelled.")
            break
        except Exception as e:
            logger.error(f"Error in reconciliation loop: {e}")

@app.on_event("startup")
async def start_reconciliation_scheduler():
    # Start the reconciliation task in the background
    asyncio.create_task(reconciliation_loop())

@app.get("/")
def read_root():
    return {
        "status": "online",
        "message": f"Welcome to {settings.PROJECT_NAME} Backend API",
        "version": "1.0.0"
    }
