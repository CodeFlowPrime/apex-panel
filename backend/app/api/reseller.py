from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
from sqlalchemy import text
from sqlalchemy.orm import Session
import uuid

from app.db.session import get_db
from app.db.models import Reseller, ClientMapping, News, Settings, BackgroundJob, AuditLog
from app.schemas.schemas import (
    ClientCreate, ClientUpdate, ClientOut, NewsOut, ResellerStats, 
    BulkStatusInput, BulkDeleteInput, BulkActionInput, ClientBatchCreate, BackgroundJobOut
)
from app.api.deps import get_current_user, get_xui_client
from app.services.xui_client import XUIClient
from app.services.sync_service import sync_single_client, sync_multiple_clients_task, run_batch_create_task, run_import_backup_task, run_bulk_action_task

router = APIRouter()

# --- Helper functions for auto-migration of new columns ---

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


def format_bytes_py(num_bytes: int) -> str:
    """Helper to convert bytes to human readable format for error messages"""
    if num_bytes <= 0:
        return "0 B"
    units = ["B", "KB", "MB", "GB", "TB"]
    i = 0
    num = float(num_bytes)
    while num >= 1024.0 and i < len(units) - 1:
        num /= 1024.0
        i += 1
    return f"{num:.2f} {units[i]}"


def ensure_archived_traffic_column(db: Session):
    try:
        db.execute(text("ALTER TABLE resellers ADD COLUMN archived_traffic BIGINT DEFAULT 0"))
        db.commit()
    except Exception:
        pass


async def archive_traffic_for_clients(emails: List[str], reseller_id: int, db: Session, xui: XUIClient):
    """Archive used traffic of clients before deletion, preserving reseller quota consumption."""
    ensure_archived_traffic_column(db)
    reseller = db.query(Reseller).filter(Reseller.id == reseller_id).first()
    if not reseller:
        return

    xui_clients = await xui.get_clients()
    traffic_by_email = {}
    for c in xui_clients:
        em = c.get("email")
        if em:
            tr = c.get("traffic")
            used = 0
            if tr:
                used = tr.get("up", 0) + tr.get("down", 0)
            elif "totalUsed" in c:
                used = c["totalUsed"]
            traffic_by_email[em] = used

    total_to_archive = sum(traffic_by_email.get(email, 0) for email in emails)

    if total_to_archive > 0:
        if not reseller.archived_traffic:
            reseller.archived_traffic = 0
        reseller.archived_traffic += total_to_archive
        db.commit()


async def get_reseller_traffic_used(reseller_id: int, db: Session, xui: XUIClient) -> int:
    ensure_archived_traffic_column(db)
    reseller = db.query(Reseller).filter(Reseller.id == reseller_id).first()
    archived = reseller.archived_traffic if reseller and reseller.archived_traffic else 0

    mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == reseller_id).all()
    if not mappings:
        return archived

    xui_clients = await xui.get_clients()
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

    current_used = sum(traffic_by_email.get(m.client_email, 0) for m in mappings)
    return current_used + archived


async def check_allocation_limit(reseller: Reseller, db: Session, xui: XUIClient, additional_bytes: int, is_unlimited_request: bool = False):
    """
    Prevents Overselling: Calculates total allocated traffic to active clients + archived (deleted) traffic.
    Blocks the creation if it exceeds the reseller's allowed limit.
    """
    if reseller.traffic_limit <= 0:
        return  # Unlimited reseller, no checks needed

    if is_unlimited_request:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot create an unlimited config (0 GB) because your reseller account has a fixed traffic quota."
        )

    archived = reseller.archived_traffic if reseller.archived_traffic else 0

    mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == reseller.id).all()
    if not mappings:
        allocated_active = 0
    else:
        xui_clients = await xui.get_clients()
        xui_by_email = {c.get("email"): c for c in xui_clients if c.get("email")}
        allocated_active = 0
        for m in mappings:
            xui_c = xui_by_email.get(m.client_email, {})
            # Safely get limit depending on XUI version
            client_limit = xui_c.get("totalGB", xui_c.get("total", 0))
            if client_limit:
                allocated_active += int(client_limit)

    total_committed = archived + allocated_active + additional_bytes

    if total_committed > reseller.traffic_limit:
        rem = max(0, reseller.traffic_limit - (archived + allocated_active))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Overselling Error: Not enough traffic quota! You only have {format_bytes_py(rem)} left to allocate."
        )


async def validate_reseller_limits(reseller: Reseller, db: Session, xui: XUIClient):
    # 1. Expiration check
    if reseller.expiry_date and reseller.expiry_date < datetime.utcnow():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your reseller account has expired. Please contact support."
        )

    # 2. Client count check
    if reseller.client_limit > 0:
        current_count = db.query(ClientMapping).filter(ClientMapping.reseller_id == reseller.id).count()
        if current_count >= reseller.client_limit:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"You have reached your client limit of {reseller.client_limit} configs."
            )

    # 3. Traffic quota check
    if reseller.traffic_limit > 0:
        used_traffic = await get_reseller_traffic_used(reseller.id, db, xui)
        if used_traffic >= reseller.traffic_limit:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your reseller traffic quota has been fully exhausted."
            )


def validate_inbound_access(reseller: Reseller, requested_inbounds: List[int]):
    if not reseller.inbound_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to use any inbounds. Contact SuperAdmin."
        )
    allowed_ids = {x.strip() for x in reseller.inbound_ids.split(",") if x.strip()}
    for rib in requested_inbounds:
        if str(rib) not in allowed_ids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Inbound ID {rib} is not allowed for your account."
            )

# --- Clients Endpoints ---

@router.get("/clients", response_model=List[ClientOut])
async def list_clients(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == current_user.id).all()
    if not mappings:
        return []

    xui_clients = await xui.get_clients()
    onlines = await xui.get_online_clients()

    xui_clients_by_email = {c.get("email"): c for c in xui_clients if c.get("email")}
    onlines_set = set(onlines)

    output = []
    for m in mappings:
        xui_c = xui_clients_by_email.get(m.client_email)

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
                up=0,
                down=0,
                total_used=0,
                is_online=False,
                sync_status=m.sync_status,
                sync_error=m.sync_error or "Not found on 3x-ui panel."
            ))

    return output


@router.post("/clients", response_model=ClientOut)
async def create_client(
    payload: ClientCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    # Perform all reseller limit checks
    await validate_reseller_limits(current_user, db, xui)

    # Check if the new allocation exceeds the reseller quota
    await check_allocation_limit(current_user, db, xui, additional_bytes=payload.total, is_unlimited_request=(payload.total == 0))

    validate_inbound_access(current_user, payload.inbound_ids)

    # Auto generate client name if empty
    client_email = payload.email.strip()
    if not client_email:
        import random
        import string
        while True:
            suffix = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
            client_email = f"client-{suffix}"
            if not db.query(ClientMapping).filter(ClientMapping.client_email == client_email).first():
                break
    else:
        # Check if client email is already in mapping
        existing_mapping = db.query(ClientMapping).filter(ClientMapping.client_email == client_email).first()
        if existing_mapping:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Client config with this name/email already exists."
            )

    sub_id = payload.sub_id if payload.sub_id else uuid.uuid4().hex[:16]
    client_payload = {
        "id": payload.id,
        "email": client_email,
        "enable": payload.enable,
        "expiryTime": payload.expiry_time,
        "totalGB": payload.total,
        "subId": sub_id,
        "flow": payload.flow,
        "limitIp": payload.limit_ip
    }

    # Write to local mappings database as PENDING
    mapping = ClientMapping(
        client_email=client_email,
        client_uuid=payload.id,
        sub_id=sub_id,
        inbound_id=payload.inbound_ids[0],
        reseller_id=current_user.id,
        is_enabled=payload.enable,
        sync_status="PENDING"
    )
    db.add(mapping)
    db.commit()
    db.refresh(mapping)

    # Run sync in background task
    background_tasks.add_task(sync_single_client, mapping.id, "create", client_payload, payload.inbound_ids)

    # Return output schema
    return ClientOut(
        email=str(client_email),
        id=str(payload.id),
        enable=bool(payload.enable),
        expiry_time=int(payload.expiry_time),
        total=int(payload.total),
        sub_id=str(sub_id),
        flow=str(payload.flow),
        inbound_ids=[int(x) for x in payload.inbound_ids],
        limit_ip=int(payload.limit_ip),
        up=0,
        down=0,
        total_used=0,
        is_online=False,
        sync_status="PENDING",
        sync_error=None
    )


@router.put("/clients/{email}", response_model=ClientOut)
async def update_client(
    email: str,
    payload: ClientUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    # Verify owner of this client config
    mapping = db.query(ClientMapping).filter(
        ClientMapping.client_email == email,
        ClientMapping.reseller_id == current_user.id
    ).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in your account."
        )

    # Check reseller limits
    await validate_reseller_limits(current_user, db, xui)

    # Check allocation diff
    xui_c = await xui.get_client(email)
    old_total = 0
    if xui_c:
        old_total = int(xui_c.get("totalGB", xui_c.get("total", 0)) or 0)
    diff = payload.total - old_total
    await check_allocation_limit(current_user, db, xui, additional_bytes=diff, is_unlimited_request=(payload.total == 0))

    validate_inbound_access(current_user, payload.inbound_ids)

    # Check if client exists on 3x-ui to get the UUID/password ID if not cached/known
    client_id = None
    if xui_c:
        client_id = xui_c.get("uuid") or xui_c.get("password") or xui_c.get("id")

    if not client_id:
        client_id = mapping.client_uuid

    client_payload = {
        "id": client_id,
        "email": email,
        "enable": payload.enable,
        "expiryTime": payload.expiry_time,
        "totalGB": payload.total,
        "subId": payload.sub_id if payload.sub_id else uuid.uuid4().hex[:16],
        "flow": payload.flow,
        "limitIp": payload.limit_ip
    }

    # Update local mapping fields and set sync state as PENDING
    mapping.inbound_id = payload.inbound_ids[0]
    mapping.is_enabled = payload.enable
    mapping.sync_status = "PENDING"
    db.commit()

    # Run sync in background task
    background_tasks.add_task(sync_single_client, mapping.id, "update", client_payload, payload.inbound_ids)

    return ClientOut(
        email=str(email),
        id=str(client_id),
        enable=bool(payload.enable),
        expiry_time=int(payload.expiry_time),
        total=int(payload.total),
        sub_id=str(client_payload["subId"]),
        flow=str(payload.flow),
        inbound_ids=[int(x) for x in payload.inbound_ids],
        limit_ip=int(payload.limit_ip),
        up=0,
        down=0,
        total_used=0,
        is_online=False,
        sync_status="PENDING",
        sync_error=None
    )


@router.delete("/clients/{email}")
async def delete_client(
    email: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    # Verify owner of this client config
    mapping = db.query(ClientMapping).filter(
        ClientMapping.client_email == email,
        ClientMapping.reseller_id == current_user.id
    ).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in your account."
        )

    # Archive traffic before deletion
    await archive_traffic_for_clients([email], current_user.id, db, xui)

    # Set sync status as PENDING in local DB so we can track deletion in background
    mapping.sync_status = "PENDING"
    db.commit()

    # Run sync in background task
    background_tasks.add_task(sync_single_client, mapping.id, "delete")

    return {"message": "Client configuration deletion requested."}


@router.post("/clients/{email}/reset")
async def reset_client_traffic(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    # Verify owner of this client config
    mapping = db.query(ClientMapping).filter(
        ClientMapping.client_email == email,
        ClientMapping.reseller_id == current_user.id
    ).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in your account."
        )

    await archive_traffic_for_clients([email], current_user.id, db, xui)

    success = await xui.reset_client_traffic(email)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to reset client traffic on the main panel."
        )
    return {"message": "Client traffic usage has been reset."}

# --- News Endpoints ---

@router.get("/news", response_model=List[NewsOut])
def get_announcements(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user)
):
    return db.query(News).order_by(News.created_at.desc()).all()


@router.get("/stats", response_model=ResellerStats)
async def get_reseller_stats(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    ensure_settings_rules_columns(db)
    panel_connected = await xui.test_connection()
    client_count = db.query(ClientMapping).filter(ClientMapping.reseller_id == current_user.id).count()
    traffic_used = await get_reseller_traffic_used(current_user.id, db, xui)
    onlines = set(await xui.get_online_clients()) if panel_connected else set()
    mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == current_user.id).all()
    online_count = sum(1 for m in mappings if m.client_email in onlines)
    settings_obj = db.query(Settings).first()

    return ResellerStats(
        username=current_user.username,
        is_active=current_user.is_active,
        traffic_limit=current_user.traffic_limit,
        traffic_used=traffic_used,
        client_limit=current_user.client_limit,
        client_count=client_count,
        expiry_date=current_user.expiry_date,
        panel_connected=panel_connected,
        online_count=online_count,
        subscription_path=settings_obj.subscription_path if settings_obj else "sub",
        subscription_domain=settings_obj.subscription_domain if settings_obj else None,
        subscription_client_domain=settings_obj.subscription_client_domain if settings_obj else None,
        allowed_expiry_days=settings_obj.allowed_expiry_days if settings_obj and settings_obj.allowed_expiry_days else "[1, 3, 7, 15, 30, 60, 90, 180, 365, 0]",
        allowed_traffic_gb=settings_obj.allowed_traffic_gb if settings_obj and settings_obj.allowed_traffic_gb else "[1, 5, 10, 20, 30, 50, 100, 200, 500, 0]",
        allowed_ip_limits=settings_obj.allowed_ip_limits if settings_obj and settings_obj.allowed_ip_limits else "[1, 2, 3, 4, 5, 10, 0]"
    )


@router.get("/inbounds")
async def get_reseller_inbounds(
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    if not current_user.inbound_ids:
        return []
    allowed = {x.strip() for x in current_user.inbound_ids.split(",") if x.strip()}
    return [ib for ib in await xui.get_inbounds() if str(ib.get("id")) in allowed]


def rewrite_link_host(link: str, target_host: str) -> str:
    if link.startswith("vmess://"):
        try:
            import base64
            import json
            vmess_b64 = link[8:]
            padding = len(vmess_b64) % 4
            if padding:
                vmess_b64 += "=" * (4 - padding)
            config = json.loads(base64.b64decode(vmess_b64).decode("utf-8"))
            config["add"] = target_host
            return f"vmess://{base64.b64encode(json.dumps(config).encode('utf-8')).decode('utf-8')}"
        except Exception:
            return link
    elif "://" in link:
        try:
            from urllib.parse import urlparse, urlunparse
            proto, rest = link.split("://", 1)
            if "@" in rest:
                userinfo, host_port_rest = rest.split("@", 1)
                del_idx = len(host_port_rest)
                for char in ["/", "?", "#"]:
                    idx = host_port_rest.find(char)
                    if idx != -1 and idx < del_idx:
                        del_idx = idx
                host_port = host_port_rest[:del_idx]
                suffix = host_port_rest[del_idx:]
                new_host = f"{target_host}:{host_port.rsplit(':', 1)[1]}" if ":" in host_port else target_host
                return f"{proto}://{userinfo}@{new_host}{suffix}"
        except Exception:
            pass
    return link


@router.get("/clients/{email}/links", response_model=List[str])
async def get_client_links(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    # Verify owner of this client config
    mapping = db.query(ClientMapping).filter(
        ClientMapping.client_email == email,
        ClientMapping.reseller_id == current_user.id
    ).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in your account."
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


@router.post("/clients/bulk-status")
async def bulk_status_clients(
    payload: BulkStatusInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user)
):
    mappings = db.query(ClientMapping).filter(
        ClientMapping.client_email.in_(payload.emails),
        ClientMapping.reseller_id == current_user.id
    ).all()

    if not mappings:
        return {"success": False, "message": "No valid configurations found."}

    for m in mappings:
        m.is_enabled = payload.enable
        m.sync_status = "PENDING"

    db.commit()

    background_tasks.add_task(sync_multiple_clients_task, [m.id for m in mappings], "update")
    return {"success": True, "count": len(mappings), "message": "Bulk status update scheduled."}


@router.post("/clients/bulk-delete")
async def bulk_delete_clients(
    payload: BulkDeleteInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    mappings = db.query(ClientMapping).filter(
        ClientMapping.client_email.in_(payload.emails),
        ClientMapping.reseller_id == current_user.id
    ).all()

    if not mappings:
        return {"success": False, "message": "No valid configurations found."}

    await archive_traffic_for_clients(payload.emails, current_user.id, db, xui)

    for m in mappings:
        m.sync_status = "PENDING"

    db.commit()

    background_tasks.add_task(sync_multiple_clients_task, [m.id for m in mappings], "delete")
    return {"success": True, "count": len(mappings), "message": "Bulk client deletion scheduled."}


@router.get("/clients/{email}/ips", response_model=List[str])
async def get_client_ips(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    # Verify owner of this client config
    mapping = db.query(ClientMapping).filter(
        ClientMapping.client_email == email,
        ClientMapping.reseller_id == current_user.id
    ).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in your account."
        )

    return await xui.get_client_ips(email)


@router.post("/clients/{email}/clear-ips")
async def clear_client_ips(
    email: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    # Verify owner of this client config
    mapping = db.query(ClientMapping).filter(
        ClientMapping.client_email == email,
        ClientMapping.reseller_id == current_user.id
    ).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in your account."
        )

    success = await xui.clear_client_ips(email)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to clear client IP logs."
        )
    return {"success": True, "message": "Client IP logs cleared successfully."}


@router.post("/clients/{email}/retry-sync")
async def retry_client_sync(
    email: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user)
):
    mapping = db.query(ClientMapping).filter(
        ClientMapping.client_email == email,
        ClientMapping.reseller_id == current_user.id
    ).first()
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Client configuration not found in your account."
        )

    mapping.sync_status = "PENDING"
    db.commit()
    background_tasks.add_task(sync_single_client, mapping.id, "sync")
    return {"success": True, "message": "Synchronization task retried."}


@router.get("/jobs/{job_id}", response_model=BackgroundJobOut)
def get_job_status(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user)
):
    job = db.query(BackgroundJob).filter(
        BackgroundJob.id == job_id,
        BackgroundJob.reseller_id == current_user.id
    ).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job


@router.post("/clients/batch", response_model=BackgroundJobOut)
async def create_clients_batch(
    payload: ClientBatchCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    await validate_reseller_limits(current_user, db, xui)

    # Check allocation limit for the entire batch
    await check_allocation_limit(current_user, db, xui, additional_bytes=payload.total * payload.count, is_unlimited_request=(payload.total == 0))

    validate_inbound_access(current_user, payload.inbound_ids)

    if current_user.client_limit > 0:
        current_count = db.query(ClientMapping).filter(ClientMapping.reseller_id == current_user.id).count()
        if current_count + payload.count > current_user.client_limit:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Requested batch of {payload.count} configs exceeds your remaining client limit of {current_user.client_limit - current_count}."
            )

    job_id = str(uuid.uuid4())
    job = BackgroundJob(
        id=job_id,
        status="PENDING",
        progress=0,
        total_tasks=payload.count,
        completed_tasks=0,
        reseller_id=current_user.id
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    background_tasks.add_task(
        run_batch_create_task,
        job_id=job_id,
        reseller_id=current_user.id,
        prefix=payload.prefix or "",
        count=payload.count,
        enable=payload.enable,
        expiry_time=payload.expiry_time,
        total=payload.total,
        flow=payload.flow,
        inbound_ids=payload.inbound_ids,
        limit_ip=payload.limit_ip
    )

    return job


@router.post("/clients/bulk", response_model=BackgroundJobOut)
async def bulk_action_clients(
    payload: BulkActionInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    if not payload.emails:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No clients specified for bulk operation."
        )

    if current_user.expiry_date and current_user.expiry_date < datetime.utcnow():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your reseller account has expired. Please contact support."
        )

    if payload.action in ["delete", "reset_traffic"]:
        await archive_traffic_for_clients(payload.emails, current_user.id, db, xui)

    job_id = str(uuid.uuid4())
    job = BackgroundJob(
        id=job_id,
        status="PENDING",
        progress=0,
        total_tasks=len(payload.emails),
        completed_tasks=0,
        reseller_id=current_user.id
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    background_tasks.add_task(
        run_bulk_action_task,
        job_id=job_id,
        reseller_id=current_user.id,
        action=payload.action,
        emails=payload.emails,
        value=payload.value
    )

    return job


from fastapi.responses import StreamingResponse
import io
import csv


@router.get("/backup/export")
async def export_backup_json(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == current_user.id).all()
    if not mappings:
        clients_data = []
    else:
        xui_clients = await xui.get_clients()
        xui_by_email = {c.get("email"): c for c in xui_clients if c.get("email")}
        clients_data = []
        for m in mappings:
            xui_c = xui_by_email.get(m.client_email)
            clients_data.append({
                "email": m.client_email,
                "id": m.client_uuid,
                "sub_id": m.sub_id,
                "inbound_ids": [int(x) for x in xui_c.get("inboundIds", [m.inbound_id]) if x is not None] if xui_c else [m.inbound_id],
                "enable": m.is_enabled,
                "expiry_time": int(xui_c.get("expiryTime", 0) or 0) if xui_c else 0,
                "total": int(xui_c.get("totalGB", xui_c.get("total", 0)) or 0) if xui_c else 0,
                "flow": str(xui_c.get("flow", "")) if xui_c else "",
                "limit_ip": int(xui_c.get("limitIp", 0) or 0) if xui_c else 0
            })

    cursor = db.execute(text("PRAGMA user_version"))
    schema_ver = cursor.fetchone()[0]

    return {
        "panel_version": "1.0.0",
        "backup_version": 2,
        "schema_version": schema_ver,
        "exported_at": datetime.utcnow().isoformat(),
        "created_by": current_user.username,
        "clients": clients_data
    }


@router.get("/backup/export-csv")
async def export_backup_csv(
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user),
    xui: XUIClient = Depends(get_xui_client)
):
    mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == current_user.id).all()
    xui_clients = await xui.get_clients()
    xui_by_email = {c.get("email"): c for c in xui_clients if c.get("email")}

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(["Email", "Client UUID", "Sub ID", "Inbound ID", "Status", "Expiry (Date)", "Traffic Limit (GB)", "IP Limit", "Flow"])

    for m in mappings:
        xui_c = xui_by_email.get(m.client_email)
        expiry_str = "Unlimited"
        if xui_c and xui_c.get("expiryTime"):
            et = xui_c.get("expiryTime")
            if et > 0:
                expiry_str = datetime.utcfromtimestamp(et / 1000).strftime("%Y-%m-%d %H:%M:%S")

        traffic_gb = 0
        limit_ip = 0
        flow_str = ""
        if xui_c:
            traffic_gb = xui_c.get("totalGB", xui_c.get("total", 0))
            limit_ip = xui_c.get("limitIp", 0)
            flow_str = xui_c.get("flow", "")

        status_str = "Active" if m.is_enabled else "Disabled"

        writer.writerow([
            m.client_email,
            m.client_uuid,
            m.sub_id or "",
            m.inbound_id,
            status_str,
            expiry_str,
            traffic_gb,
            limit_ip,
            flow_str
        ])

    output.seek(0)
    response = StreamingResponse(iter([output.getvalue()]), media_type="text/csv")
    response.headers["Content-Disposition"] = f"attachment; filename=apex_clients_backup_{datetime.now().strftime('%Y%m%d')}.csv"
    return response


@router.post("/backup/import/analyze")
async def analyze_import_backup(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user)
):
    clients_list = payload.get("clients")
    if clients_list is None or not isinstance(clients_list, list):
        raise HTTPException(status_code=400, detail="Invalid backup file format: missing clients list.")

    total = len(clients_list)
    will_create = 0
    will_replace = 0
    conflicting_duplicates = 0

    for c in clients_list:
        email = c.get("email")
        if not email:
            continue

        existing = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
        if not existing:
            will_create += 1
        elif existing.reseller_id == current_user.id:
            will_replace += 1
        else:
            conflicting_duplicates += 1

    return {
        "total_backup_clients": total,
        "will_create": will_create,
        "will_replace": will_replace,
        "conflicting_duplicates": conflicting_duplicates,
        "backup_version": payload.get("backup_version", 1),
        "schema_version": payload.get("schema_version", 1),
        "exported_at": payload.get("exported_at", "")
    }


@router.post("/backup/import/execute", response_model=BackgroundJobOut)
async def execute_import_backup(
    payload: dict,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: Reseller = Depends(get_current_user)
):
    backup = payload.get("backup")
    mode = payload.get("mode")
    if not backup or not mode:
        raise HTTPException(status_code=400, detail="Missing backup content or import mode.")

    clients_list = backup.get("clients")
    if clients_list is None or not isinstance(clients_list, list):
        raise HTTPException(status_code=400, detail="Invalid backup file format: missing clients list.")

    if mode not in ("SKIP", "REPLACE", "RENAME"):
        raise HTTPException(status_code=400, detail="Invalid import mode. Must be SKIP, REPLACE, or RENAME.")

    job_id = str(uuid.uuid4())
    job = BackgroundJob(
        id=job_id,
        status="PENDING",
        progress=0,
        total_tasks=len(clients_list),
        completed_tasks=0,
        reseller_id=current_user.id
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    background_tasks.add_task(
        run_import_backup_task,
        job_id=job_id,
        reseller_id=current_user.id,
        clients_list=clients_list,
        mode=mode
    )

    return job
