from typing import List
import os
import shutil
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, BackgroundTasks
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.db.session import get_db, engine
from app.core.config import settings
from app.db.models import Reseller, Settings, ClientMapping, News
from app.schemas.schemas import (
    SettingsBase, SettingsOut, ResellerCreate, ResellerUpdate, ResellerOut, 
    NewsCreate, NewsOut, SuperAdminStats, SuperAdminUpdate, ClientOut
)
from app.api.deps import require_superadmin, get_xui_client
from app.core.security import get_password_hash
from app.services.xui_client import XUIClient
from app.api.reseller import rewrite_link_host
from app.services.sync_service import sync_reseller_clients_task, sync_single_client

router = APIRouter()

# --- Helper Functions for Auto-Migration of New Columns ---

def ensure_settings_rules_columns(db: Session):
    try:
        db.execute(text("ALTER TABLE settings ADD COLUMN allowed_expiry_days VARCHAR DEFAULT '[1, 3, 7, 15, 30, 60, 90, 180, 365, 0]'"))
        db.commit()
    except Exception:
        pass
    try:
        db.execute(text("ALTER TABLE settings ADD COLUMN allowed_traffic_gb VARCHAR DEFAULT '[1, 5, 10, 20, 30, 50, 100, 200, 500, 0]'"))
        db.commit()
    except Exception:
        pass
    try:
        db.execute(text("ALTER TABLE settings ADD COLUMN allowed_ip_limits VARCHAR DEFAULT '[1, 2, 3, 4, 5, 10, 0]'"))
        db.commit()
    except Exception:
        pass


def ensure_archived_traffic_column(db: Session):
    try:
        db.execute(text("ALTER TABLE resellers ADD COLUMN archived_traffic BIGINT DEFAULT 0"))
        db.commit()
    except Exception:
        pass


async def archive_traffic_for_client_admin(email: str, db: Session, xui: XUIClient):
    """Archive the used traffic of a client before deleting, so the reseller's total quota consumption is preserved."""
    ensure_archived_traffic_column(db)
    mapping = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
    if mapping:
        reseller = db.query(Reseller).filter(Reseller.id == mapping.reseller_id).first()
        if reseller:
            xui_c = await xui.get_client(email)
            if xui_c:
                tr = xui_c.get("traffic")
                used = tr.get("up", 0) + tr.get("down", 0) if tr else xui_c.get("totalUsed", 0)
                if used > 0:
                    if not reseller.archived_traffic:
                        reseller.archived_traffic = 0
                    reseller.archived_traffic += used
                    db.commit()


# --- Settings Endpoints ---

def update_env_file(
    http_port: int,
    https_port: int,
    secret_key: str,
    domain: str,
    certbot_email: str,
    ssl_cert: str,
    ssl_key: str,
    staging: bool
):
    possible_paths = [
        "/app/.env",
        os.path.join(os.getcwd(), ".env"),
        os.path.join(os.getcwd(), "..", ".env"),
        os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".env"),
        "/home/ahmad/Desktop/panel/apex-panel/.env"
    ]
    env_path = None
    for p in possible_paths:
        if os.path.exists(p):
            env_path = p
            break

    if not env_path:
        base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        project_dir = os.path.dirname(base_dir)
        env_path = os.path.join(project_dir, ".env")

    env_data = {}
    if os.path.exists(env_path):
        try:
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith("#") and "=" in line:
                        parts = line.split("=", 1)
                        if len(parts) == 2:
                            env_data[parts[0].strip()] = parts[1].strip()
        except Exception as e:
            import logging
            logger = logging.getLogger(__name__)
            logger.error(f"Failed to read .env file at {env_path}: {e}")

    env_data["HTTP_PORT"] = str(http_port)
    env_data["HTTPS_PORT"] = str(https_port)
    env_data["SECRET_KEY"] = secret_key or ""
    env_data["DOMAIN"] = domain or ""
    env_data["CERTBOT_EMAIL"] = certbot_email or ""
    env_data["SSL_CERT"] = ssl_cert or ""
    env_data["SSL_KEY"] = ssl_key or ""
    env_data["STAGING"] = "1" if staging else "0"

    try:
        with open(env_path, "w", encoding="utf-8") as f:
            f.write("# ══════════════════════════════════════════════════════════════════\n")
            f.write("#  ApexPanel — Generated Environment File\n")
            f.write("# ══════════════════════════════════════════════════════════════════\n")
            for k, v in env_data.items():
                f.write(f"{k}={v}\n")
    except Exception as e:
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Failed to write to .env file at {env_path}: {e}")



@router.get("/settings", response_model=SettingsOut)
def get_settings(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    ensure_settings_rules_columns(db)

    db_settings = db.query(Settings).first()
    if not db_settings:
        db_settings = Settings(
            panel_url="",
            api_token="",
            system_name="ApexPanel",
            subscription_path="sub",
            http_port=int(os.getenv("HTTP_PORT", "80")),
            https_port=int(os.getenv("HTTPS_PORT", "443")),
            secret_key=os.getenv("SECRET_KEY", ""),
            domain=os.getenv("DOMAIN", ""),
            certbot_email=os.getenv("CERTBOT_EMAIL", ""),
            ssl_cert=os.getenv("SSL_CERT", ""),
            ssl_key=os.getenv("SSL_KEY", ""),
            staging=os.getenv("STAGING", "0") == "1",
            allowed_expiry_days="[1, 3, 7, 15, 30, 60, 90, 180, 365, 0]",
            allowed_traffic_gb="[1, 5, 10, 20, 30, 50, 100, 200, 500, 0]",
            allowed_ip_limits="[1, 2, 3, 4, 5, 10, 0]"
        )
        db.add(db_settings)
        db.commit()
        db.refresh(db_settings)
        return db_settings

    updated = False
    # Always sync env vars into DB so Server Environment tab reflects current .env
    env_secret = os.getenv("SECRET_KEY")
    env_http_port = os.getenv("HTTP_PORT")
    env_https_port = os.getenv("HTTPS_PORT")
    env_domain = os.getenv("DOMAIN")
    env_certbot_email = os.getenv("CERTBOT_EMAIL")
    env_ssl_cert = os.getenv("SSL_CERT")
    env_ssl_key = os.getenv("SSL_KEY")
    env_staging = os.getenv("STAGING")

    if env_secret and db_settings.secret_key != env_secret:
        db_settings.secret_key = env_secret
        updated = True
    if env_http_port:
        try:
            port_val = int(env_http_port)
            if db_settings.http_port != port_val:
                db_settings.http_port = port_val
                updated = True
        except Exception:
            pass
    if env_https_port:
        try:
            port_val = int(env_https_port)
            if db_settings.https_port != port_val:
                db_settings.https_port = port_val
                updated = True
        except Exception:
            pass
    if env_domain and db_settings.domain != env_domain:
        db_settings.domain = env_domain
        updated = True
    if env_certbot_email and db_settings.certbot_email != env_certbot_email:
        db_settings.certbot_email = env_certbot_email
        updated = True
    if env_ssl_cert and db_settings.ssl_cert != env_ssl_cert:
        db_settings.ssl_cert = env_ssl_cert
        updated = True
    if env_ssl_key and db_settings.ssl_key != env_ssl_key:
        db_settings.ssl_key = env_ssl_key
        updated = True
    if env_staging is not None:
        staging_val = env_staging == "1"
        if db_settings.staging != staging_val:
            db_settings.staging = staging_val
            updated = True

    if updated:
        db.commit()
        db.refresh(db_settings)

    return db_settings


@router.post("/settings", response_model=SettingsOut)
def update_settings(
    payload: SettingsBase,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    ensure_settings_rules_columns(db)

    db_settings = db.query(Settings).first()
    if not db_settings:
        db_settings = Settings()
        db.add(db_settings)

    db_settings.panel_url = payload.panel_url
    db_settings.api_token = payload.api_token
    db_settings.system_name = payload.system_name
    db_settings.subscription_domain = payload.subscription_domain
    db_settings.subscription_client_domain = payload.subscription_client_domain
    db_settings.subscription_web_url = payload.subscription_web_url
    db_settings.subscription_ssl_cert = payload.subscription_ssl_cert
    db_settings.subscription_ssl_key = payload.subscription_ssl_key
    if payload.subscription_path:
        db_settings.subscription_path = payload.subscription_path.replace("'", "").replace('"', '').replace("/", "").replace("\\", "").strip() or "sub"
    else:
        db_settings.subscription_path = "sub"

    db_settings.http_port = payload.http_port if payload.http_port is not None else 80
    db_settings.https_port = payload.https_port if payload.https_port is not None else 443
    db_settings.secret_key = payload.secret_key or ""
    db_settings.domain = payload.domain or ""
    db_settings.certbot_email = payload.certbot_email or ""
    db_settings.ssl_cert = payload.ssl_cert or ""
    db_settings.ssl_key = payload.ssl_key or ""
    db_settings.staging = payload.staging or False

    # Reseller rules — new fields
    db_settings.allowed_expiry_days = payload.allowed_expiry_days
    db_settings.allowed_traffic_gb = payload.allowed_traffic_gb
    db_settings.allowed_ip_limits = payload.allowed_ip_limits

    db.commit()
    db.refresh(db_settings)

    try:
        update_env_file(
            http_port=db_settings.http_port,
            https_port=db_settings.https_port,
            secret_key=db_settings.secret_key,
            domain=db_settings.domain,
            certbot_email=db_settings.certbot_email,
            ssl_cert=db_settings.ssl_cert,
            ssl_key=db_settings.ssl_key,
            staging=db_settings.staging
        )
    except Exception as e:
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Failed to update .env file: {e}")

    return db_settings



@router.post("/settings/test-connection")
async def test_connection(
    payload: SettingsBase,
    current_user: Reseller = Depends(require_superadmin)
):
    client = XUIClient(payload.panel_url, payload.api_token)
    try:
        success = await client.test_connection()
        return {"success": success, "message": "Connected successfully!" if success else "Failed to connect to 3x-ui panel"}
    finally:
        await client.close()

# --- Inbounds Endpoints ---

@router.get("/inbounds")
async def get_inbounds(
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    return await xui.get_inbounds()

# --- Resellers CRUD Endpoints ---

@router.get("/resellers", response_model=List[ResellerOut])
async def list_resellers(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    ensure_archived_traffic_column(db)

    resellers = db.query(Reseller).filter(Reseller.is_superadmin == False).all()

    # Fetch all clients and onlines from 3x-ui to calculate live usage
    xui_clients = await xui.get_clients()
    onlines = await xui.get_online_clients()
    onlines_set = set(onlines)

    # Create traffic lookup by email
    traffic_by_email = {}
    for c in xui_clients:
        email = c.get("email")
        if email:
            traffic_obj = c.get("traffic")
            total_used = 0
            if traffic_obj:
                total_used = traffic_obj.get("up", 0) + traffic_obj.get("down", 0)
            elif "totalUsed" in c:
                total_used = c["totalUsed"]
            traffic_by_email[email] = total_used

    # Build response with dynamically calculated stats
    output = []
    for r in resellers:
        # Sum traffic and count onlines of all mappings belonging to this reseller
        mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == r.id).all()
        archived = r.archived_traffic if r.archived_traffic else 0

        res_data = ResellerOut.from_orm(r)
        res_data.traffic_used = sum(traffic_by_email.get(m.client_email, 0) for m in mappings) + archived
        res_data.client_count = len(mappings)
        res_data.online_count = sum(1 for m in mappings if m.client_email in onlines_set)
        output.append(res_data)

    return output


@router.post("/resellers", response_model=ResellerOut)
def create_reseller(
    payload: ResellerCreate,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    # Check if username exists
    existing = db.query(Reseller).filter(Reseller.username == payload.username).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already exists"
        )

    hashed_pwd = get_password_hash(payload.password)
    reseller = Reseller(
        username=payload.username,
        hashed_password=hashed_pwd,
        is_active=payload.is_active,
        is_superadmin=False,
        traffic_limit=payload.traffic_limit,
        client_limit=payload.client_limit,
        expiry_date=payload.expiry_date,
        inbound_ids=payload.inbound_ids
    )
    db.add(reseller)
    db.commit()
    db.refresh(reseller)
    return reseller


@router.put("/resellers/{id}", response_model=ResellerOut)
def update_reseller(
    id: int,
    payload: ResellerUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    reseller = db.query(Reseller).filter(Reseller.id == id, Reseller.is_superadmin == False).first()
    if not reseller:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reseller not found"
        )

    sync_needed = False
    if payload.password:
        reseller.hashed_password = get_password_hash(payload.password)
    if payload.is_active is not None and reseller.is_active != payload.is_active:
        reseller.is_active = payload.is_active
        sync_needed = True
    if payload.traffic_limit is not None and reseller.traffic_limit != payload.traffic_limit:
        reseller.traffic_limit = payload.traffic_limit
        sync_needed = True
    if payload.client_limit is not None and reseller.client_limit != payload.client_limit:
        reseller.client_limit = payload.client_limit
        sync_needed = True
    if payload.expiry_date is not None and reseller.expiry_date != payload.expiry_date:
        reseller.expiry_date = payload.expiry_date
        sync_needed = True
    if payload.inbound_ids is not None and reseller.inbound_ids != payload.inbound_ids:
        reseller.inbound_ids = payload.inbound_ids
        sync_needed = True

    db.commit()
    db.refresh(reseller)

    if sync_needed:
        # Trigger background task to synchronize all reseller's client states on 3x-ui
        background_tasks.add_task(sync_reseller_clients_task, reseller.id)

    return reseller


@router.delete("/resellers/{id}")
async def delete_reseller(
    id: int,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    reseller = db.query(Reseller).filter(Reseller.id == id, Reseller.is_superadmin == False).first()
    if not reseller:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reseller not found"
        )

    # Delete all clients created by this reseller from the main 3x-ui panel
    mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == reseller.id).all()
    for m in mappings:
        await xui.delete_client(m.client_email)

    db.delete(reseller)
    db.commit()
    return {"message": "Reseller and all their clients deleted successfully!"}

# --- News Endpoints ---

@router.get("/news", response_model=List[NewsOut])
def list_news(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    return db.query(News).order_by(News.created_at.desc()).all()


@router.post("/news", response_model=NewsOut)
def create_news(
    payload: NewsCreate,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    item = News(message=payload.message)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/news/{id}")
def delete_news(
    id: int,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    item = db.query(News).filter(News.id == id).first()
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="News not found"
        )
    db.delete(item)
    db.commit()
    return {"message": "News deleted successfully!"}

# --- Stats Endpoints ---

@router.get("/stats", response_model=SuperAdminStats)
async def get_global_stats(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    ensure_archived_traffic_column(db)

    panel_connected = await xui.test_connection()
    total_resellers = db.query(Reseller).filter(Reseller.is_superadmin == False).count()
    total_clients = db.query(ClientMapping).count()

    # Get online clients from 3x-ui and intersect with reseller clients
    onlines = await xui.get_online_clients() if panel_connected else []
    onlines_set = set(onlines)

    # Calculate total traffic limit allocated to resellers
    resellers = db.query(Reseller).filter(Reseller.is_superadmin == False).all()
    total_traffic_limit = sum(r.traffic_limit for r in resellers)

    # Calculate real-time traffic used by all reseller clients
    xui_clients = await xui.get_clients() if panel_connected else []
    traffic_by_email = {}
    for c in xui_clients:
        email = c.get("email")
        if email:
            traffic_obj = c.get("traffic")
            total_used = 0
            if traffic_obj:
                total_used = traffic_obj.get("up", 0) + traffic_obj.get("down", 0)
            elif "totalUsed" in c:
                total_used = c["totalUsed"]
            traffic_by_email[email] = total_used

    mappings = db.query(ClientMapping).all()
    total_archived = sum(r.archived_traffic for r in resellers if r.archived_traffic)
    total_traffic_used = sum(traffic_by_email.get(m.client_email, 0) for m in mappings) + total_archived
    total_onlines = sum(1 for m in mappings if m.client_email in onlines_set)

    return SuperAdminStats(
        total_resellers=total_resellers,
        total_clients=total_clients,
        total_onlines=total_onlines,
        total_traffic_limit=total_traffic_limit,
        total_traffic_used=total_traffic_used,
        panel_connected=panel_connected
    )



@router.get("/clients/{email}/links", response_model=List[str])
async def get_client_links_admin(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    mapping = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in database."
        )

    links = await xui.get_client_links(email)

    settings_obj = db.query(Settings).first()
    if settings_obj and settings_obj.subscription_domain:
        target_host = settings_obj.subscription_domain
        links = [rewrite_link_host(link, target_host) for link in links]

    # Append the client email to the end of the connection link dynamically
    import urllib.parse
    import base64
    import json
    final_links = []
    for link in links:
        if link.startswith("vmess://"):
            try:
                vmess_b64 = link[8:]
                padding = len(vmess_b64) % 4
                if padding:
                    vmess_b64 += "=" * (4 - padding)
                config = json.loads(base64.b64decode(vmess_b64).decode("utf-8"))
                old_ps = config.get("ps", "")
                config["ps"] = f"{old_ps} - {email}" if old_ps else email
                final_links.append(f"vmess://{base64.b64encode(json.dumps(config).encode('utf-8')).decode('utf-8')}")
            except Exception:
                final_links.append(link)
        elif "://" in link:
            try:
                parsed = urllib.parse.urlparse(link)
                old_fragment = urllib.parse.unquote(parsed.fragment)
                new_fragment = urllib.parse.quote(f"{old_fragment} - {email}" if old_fragment else email)
                parsed = parsed._replace(fragment=new_fragment)
                final_links.append(urllib.parse.urlunparse(parsed))
            except Exception:
                final_links.append(link)
        else:
            final_links.append(link)

    return final_links



@router.put("/profile", response_model=ResellerOut)
def update_superadmin_profile(
    payload: SuperAdminUpdate,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    if payload.username:
        # Check if username is already taken by another reseller
        existing = db.query(Reseller).filter(Reseller.username == payload.username, Reseller.id != current_user.id).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Username already taken"
            )
        current_user.username = payload.username
    if payload.password:
        current_user.hashed_password = get_password_hash(payload.password)
    db.commit()
    db.refresh(current_user)
    return current_user



@router.get("/clients", response_model=List[ClientOut])
async def list_all_clients(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    mappings = db.query(ClientMapping).all()
    if not mappings:
        return []

    xui_clients = await xui.get_clients()
    onlines = await xui.get_online_clients()

    # Map reseller ID to username
    resellers = db.query(Reseller).filter(Reseller.is_superadmin == False).all()
    reseller_names = {r.id: r.username for r in resellers}

    xui_clients_by_email = {c.get("email"): c for c in xui_clients if c.get("email")}
    onlines_set = set(onlines)

    output = []
    for m in mappings:
        xui_c = xui_clients_by_email.get(m.client_email)
        reseller_user = reseller_names.get(m.reseller_id, "Unknown")

        if xui_c:
            traffic_obj = xui_c.get("traffic")
            up = 0
            down = 0
            if traffic_obj:
                up = traffic_obj.get("up", 0)
                down = traffic_obj.get("down", 0)
            elif "totalUsed" in xui_c:
                up = xui_c["totalUsed"]

            total_used = up + down
            is_online = m.client_email in onlines_set

            # Support both totalGB and total for different XUI versions
            c_total = xui_c.get("totalGB") if xui_c.get("totalGB") is not None else xui_c.get("total", 0)

            output.append(ClientOut(
                email=m.client_email,
                id=str(xui_c.get("uuid") or xui_c.get("password") or xui_c.get("id") or m.client_uuid),
                enable=m.is_enabled,
                expiry_time=int(xui_c.get("expiryTime", 0) or 0),
                total=int(c_total),
                sub_id=str(xui_c.get("subId", m.sub_id or "")),
                flow=str(xui_c.get("flow", "")),
                inbound_ids=[int(x) for x in xui_c.get("inboundIds", [m.inbound_id]) if x is not None],
                limit_ip=int(xui_c.get("limitIp", 0) or 0),
                reseller_username=reseller_user,
                up=int(up),
                down=int(down),
                total_used=int(total_used),
                is_online=bool(is_online),
                sync_status=m.sync_status,
                sync_error=m.sync_error
            ))
        else:
            output.append(ClientOut(
                email=m.client_email,
                id=m.client_uuid,
                enable=m.is_enabled,
                expiry_time=0,
                total=0,
                sub_id=m.sub_id or "",
                flow="",
                inbound_ids=[m.inbound_id],
                limit_ip=0,
                reseller_username=reseller_user,
                up=0,
                down=0,
                total_used=0,
                is_online=False,
                sync_status=m.sync_status,
                sync_error=m.sync_error or "Not found on 3x-ui panel."
            ))

    return output



@router.get("/clients/{email}/ips", response_model=List[str])
async def get_client_ips_admin(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    mapping = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in database."
        )

    return await xui.get_client_ips(email)



@router.post("/clients/{email}/clear-ips")
async def clear_client_ips_admin(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    mapping = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in database."
        )

    success = await xui.clear_client_ips(email)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to clear client IP logs."
        )
    return {"success": True, "message": "Client IP logs cleared successfully."}



@router.delete("/clients/{email}")
async def delete_client_admin(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    mapping = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in database."
        )

    # Archive traffic before deletion so reseller's total usage stays accurate
    await archive_traffic_for_client_admin(email, db, xui)

    success = await xui.delete_client(email)
    if not success:
        # Check if client exists on xray first
        xui_clients = await xui.get_clients()
        exists = any(c.get("email") == email for c in xui_clients)
        if exists:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to delete client from main panel."
            )

    db.delete(mapping)
    db.commit()
    return {"success": True, "message": "Client configuration deleted successfully."}



@router.post("/clients/{email}/reset")
async def reset_client_traffic_admin(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin),
    xui: XUIClient = Depends(get_xui_client)
):
    mapping = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in database."
        )

    success = await xui.reset_client_traffic(email)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to reset client traffic."
        )
    return {"success": True, "message": "Client traffic usage has been reset."}



def get_db_file_path() -> str:
    db_url = settings.DATABASE_URL
    if db_url.startswith("sqlite:///"):
        return db_url[10:]
    elif db_url.startswith("sqlite://"):
        return db_url[9:]
    raise ValueError("Database is not SQLite")



@router.get("/backup")
def download_backup(
    current_user: Reseller = Depends(require_superadmin)
):
    try:
        db_path = get_db_file_path()
        if not os.path.exists(db_path):
            raise HTTPException(status_code=404, detail="Database file not found")

        # Create a temp copy of the db using sqlite3 backup API to flush all WAL transactions
        temp_backup = f"{db_path}.backup"
        
        import sqlite3
        src = sqlite3.connect(db_path)
        dst = sqlite3.connect(temp_backup)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()

        return FileResponse(
            path=temp_backup,
            filename="apex_panel_backup.db",
            media_type="application/octet-stream",
            background=BackgroundTask(lambda: os.remove(temp_backup) if os.path.exists(temp_backup) else None)
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to create backup: {str(e)}")



@router.post("/restore")
async def restore_backup(
    file: UploadFile = File(...),
    current_user: Reseller = Depends(require_superadmin)
):
    temp_restore = None
    try:
        db_path = get_db_file_path()

        # Read file content
        content = await file.read()
        # Basic validation: check SQLite header "SQLite format 3\x00"
        if not content.startswith(b"SQLite format 3\x00"):
            raise HTTPException(status_code=400, detail="Invalid backup file. Must be a valid SQLite database.")

        # Create a temp file to hold the restored database
        temp_restore = f"{db_path}.restore"
        with open(temp_restore, "wb") as f:
            f.write(content)

        # Close DB connections (dispose engine) so we can release current locks
        engine.dispose()

        # Use sqlite3 backup API to safely restore the database transactionally
        import sqlite3
        src = sqlite3.connect(temp_restore)
        dst = sqlite3.connect(db_path, timeout=10.0)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()

        # Remove WAL and SHM files to prevent corruption or restoring old transactions
        import logging
        logger = logging.getLogger(__name__)
        for suffix in ["-wal", "-shm"]:
            fpath = db_path + suffix
            if os.path.exists(fpath):
                try:
                    os.remove(fpath)
                    logger.info(f"Removed stale database journal/WAL file: {fpath}")
                except Exception as ex:
                    logger.warning(f"Could not remove WAL/SHM file {fpath}: {ex}")

        return {"success": True, "message": "Database restored successfully."}
    except Exception as e:
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"Database restore failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Failed to restore backup: {str(e)}")
    finally:
        if temp_restore and os.path.exists(temp_restore):
            try:
                os.remove(temp_restore)
            except Exception:
                pass



@router.post("/clients/{email}/retry-sync")
async def retry_client_sync_admin(
    email: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(require_superadmin)
):
    mapping = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in database."
        )

    mapping.sync_status = "PENDING"
    db.commit()
    background_tasks.add_task(sync_single_client, mapping.id, "sync")
    return {"success": True, "message": "Synchronization task retried."}
