import logging
import asyncio
from datetime import datetime
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from app.db.session import SessionLocal
from app.db.models import ClientMapping, Reseller, Settings
from app.services.xui_client import XUIClient

logger = logging.getLogger(__name__)

BATCH_SYNC_DELAY = 0.015  # 15ms safety delay (optimized for 3x-ui 3.3.1+ live gRPC config apply)


async def get_reseller_traffic_used_local(reseller_id: int, db: Session, xui: XUIClient) -> int:
    mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == reseller_id).all()
    if not mappings:
        return 0
        
    if len(mappings) <= 10:
        total_used = 0
        for m in mappings:
            c = await xui.get_client(m.client_email)
            if c:
                total_used += c.get("usedTraffic", 0)
        return total_used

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
            elif "usedTraffic" in c:
                total_used = c["usedTraffic"]
            traffic_by_email[email] = total_used
            
    return sum(traffic_by_email.get(m.client_email, 0) for m in mappings)

async def sync_single_client(mapping_id: int, action: str, client_data: Dict[str, Any] = None, inbound_ids: List[int] = None):
    """
    Synchronizes a single client config mapping to the 3x-ui panel.
    This runs asynchronously in a FastAPI background task or scheduler thread.
    """
    db = SessionLocal()
    try:
        mapping = db.query(ClientMapping).filter(ClientMapping.id == mapping_id).first()
        if not mapping:
            logger.error(f"Sync failed: ClientMapping {mapping_id} not found in database.")
            return

        reseller = db.query(Reseller).filter(Reseller.id == mapping.reseller_id).first()
        if not reseller:
            logger.error(f"Sync failed: Reseller not found for client mapping {mapping.client_email}")
            return
            
        settings_obj = db.query(Settings).first()
        if not settings_obj or not settings_obj.panel_url or not settings_obj.api_token:
            logger.error("Sync failed: Settings/3x-ui panel credentials not configured.")
            mapping.sync_status = "FAILED"
            mapping.sync_error = "Main panel configurations are missing."
            db.commit()
            return

        xui = XUIClient(settings_obj.panel_url, settings_obj.api_token)
        try:
            # Check reseller active state, expiry, and traffic quota
            reseller_active = reseller.is_active
            if reseller.expiry_date and reseller.expiry_date < datetime.utcnow():
                reseller_active = False
                
            if reseller_active and reseller.traffic_limit > 0:
                used_traffic = await get_reseller_traffic_used_local(reseller.id, db, xui)
                if used_traffic >= reseller.traffic_limit:
                    reseller_active = False

            # Desired state is active only if: reseller is active AND reseller wants client enabled (mapping.is_enabled)
            desired_enable = reseller_active and mapping.is_enabled

            # Mark sync status as PENDING in DB
            mapping.sync_status = "PENDING"
            db.commit()

            # Retrieve client details from 3x-ui using single fetch
            xui_client = await xui.get_client(mapping.client_email)

            if action == "delete":
                if xui_client:
                    success = await xui.delete_client(mapping.client_email)
                    if not success:
                        raise Exception("Failed to delete client from 3x-ui panel.")
                # If deleted, remove the mapping from our DB
                db.delete(mapping)
                db.commit()
                return

            elif action in ("create", "update", "sync"):
                if not xui_client:
                    if action == "create" and client_data and inbound_ids:
                        # Add client to 3x-ui
                        client_data["enable"] = desired_enable
                        success = await xui.add_client(inbound_ids, client_data)
                        if not success:
                            raise Exception("Failed to create client on 3x-ui panel.")
                    else:
                        raise Exception("Client config does not exist on 3x-ui panel.")
                else:
                    current_enable = bool(xui_client.get("enable", True))
                    # Check if status, limits or metadata differ
                    # We only update if state differs or if update payload is explicitly supplied
                    if current_enable != desired_enable or action == "update":
                        # Resolve credential ID safely: check uuid/password first, then id, and force string type
                        raw_id = xui_client.get("uuid") or xui_client.get("password") or xui_client.get("id")
                        client_id_str = str(raw_id) if raw_id is not None else ""

                        updated_payload = {
                            "id": client_id_str,
                            "email": mapping.client_email,
                            "enable": desired_enable,
                            "expiryTime": int(xui_client.get("expiryTime", 0) or 0),
                            "totalGB": int(xui_client.get("totalGB", 0) or 0),
                            "subId": str(xui_client.get("subId", "")),
                            "flow": str(xui_client.get("flow", "")),
                            "limitIp": int(xui_client.get("limitIp", 0) or 0)
                        }
                        
                        if client_data:
                            updated_payload.update({
                                "expiryTime": client_data.get("expiryTime", updated_payload["expiryTime"]),
                                "totalGB": client_data.get("totalGB", updated_payload["totalGB"]),
                                "subId": client_data.get("subId", updated_payload["subId"]),
                                "flow": client_data.get("flow", updated_payload["flow"]),
                                "limitIp": client_data.get("limitIp", updated_payload["limitIp"])
                            })
                            
                        target_inbound_ids = inbound_ids or [int(x) for x in xui_client.get("inboundIds", [mapping.inbound_id]) if x is not None]
                        
                        success = await xui.update_client(mapping.client_email, updated_payload, target_inbound_ids)
                        if not success:
                            raise Exception("Failed to update client status on 3x-ui panel.")

            mapping.sync_status = "SYNCED"
            mapping.sync_error = None
            db.commit()

        except Exception as e:
            logger.error(f"Error during client sync for {mapping.client_email}: {e}")
            mapping.sync_status = "FAILED"
            mapping.sync_error = str(e)
            db.commit()
        finally:
            await xui.close()
            
    except Exception as e:
        logger.error(f"Global error in sync_single_client: {e}")
    finally:
        db.close()

async def sync_reseller_clients_task(reseller_id: int):
    """
    Syncs all clients belonging to a reseller.
    Executed when reseller is enabled/disabled/expired/renewed.
    Processes clients sequentially with a small delay to protect 3x-ui core.
    """
    db = SessionLocal()
    try:
        mappings = db.query(ClientMapping).filter(ClientMapping.reseller_id == reseller_id).all()
        if not mappings:
            return
            
        logger.info(f"Triggering background sync for reseller {reseller_id} ({len(mappings)} clients)...")
        for m in mappings:
            await sync_single_client(m.id, "sync")
            await asyncio.sleep(BATCH_SYNC_DELAY) # Optimized network safety delay
    except Exception as e:
        logger.error(f"Reseller sync task error: {e}")
    finally:
        db.close()

async def sync_multiple_clients_task(mapping_ids: List[int], action: str):
    """
    Syncs a list of client mapping IDs sequentially with safety delays.
    """
    logger.info(f"Triggering background sync for {len(mapping_ids)} clients (action: {action})...")
    for mid in mapping_ids:
        await sync_single_client(mid, action)
        await asyncio.sleep(BATCH_SYNC_DELAY) # Optimized safety delay

def generate_fixed_suffix(length: int = 6) -> str:
    import string
    import random
    chars = string.ascii_uppercase + string.digits
    return "".join(random.choice(chars) for _ in range(length))

async def run_batch_create_task(
    job_id: str,
    reseller_id: int,
    prefix: str,
    count: int,
    enable: bool,
    expiry_time: int,
    total: int,
    flow: str,
    inbound_ids: List[int],
    limit_ip: int
):
    import uuid
    db = SessionLocal()
    from app.db.models import BackgroundJob, AuditLog, ClientMapping, Settings, Reseller
    
    job = db.query(BackgroundJob).filter(BackgroundJob.id == job_id).first()
    if not job:
        db.close()
        logger.error(f"Batch Create Job {job_id} not found in DB.")
        return
        
    job.status = "RUNNING"
    job.total_tasks = count
    db.commit()
    
    settings_obj = db.query(Settings).first()
    if not settings_obj or not settings_obj.panel_url or not settings_obj.api_token:
        job.status = "FAILED"
        job.error_message = "Main panel credentials are not configured."
        db.commit()
        db.close()
        return

    xui = XUIClient(settings_obj.panel_url, settings_obj.api_token)
    completed = 0
    errors = []
    
    try:
        reseller = db.query(Reseller).filter(Reseller.id == reseller_id).first()
        reseller_username = reseller.username if reseller else f"Reseller #{reseller_id}"

        for i in range(count):
            suffix = generate_fixed_suffix(6)
            email_val = f"{prefix}-{suffix}" if prefix else suffix
            
            while db.query(ClientMapping).filter(ClientMapping.client_email == email_val).first():
                suffix = generate_fixed_suffix(6)
                email_val = f"{prefix}-{suffix}" if prefix else suffix
                
            client_uuid = str(uuid.uuid4())
            sub_id = uuid.uuid4().hex[:16]
            
            mapping = ClientMapping(
                client_email=email_val,
                client_uuid=client_uuid,
                sub_id=sub_id,
                inbound_id=inbound_ids[0],
                reseller_id=reseller_id,
                is_enabled=enable,
                sync_status="PENDING"
            )
            db.add(mapping)
            db.commit()
            db.refresh(mapping)
            
            client_payload = {
                "id": client_uuid,
                "email": email_val,
                "enable": enable,
                "expiryTime": expiry_time,
                "totalGB": total,
                "subId": sub_id,
                "flow": flow,
                "limitIp": limit_ip
            }
            
            success = await xui.add_client(inbound_ids, client_payload)
            if success:
                mapping.sync_status = "SYNCED"
                mapping.sync_error = None
                mapping.sync_error_code = None
            else:
                mapping.sync_status = "FAILED"
                mapping.sync_error = "Failed to create client on 3x-ui panel."
                mapping.sync_error_code = "XUI_API_ERROR"
                errors.append(f"Client {email_val} failed to sync.")
                
            db.commit()
            
            completed += 1
            job.completed_tasks = completed
            job.progress = int((completed / count) * 100)
            db.commit()
            
            await asyncio.sleep(BATCH_SYNC_DELAY)
            
        audit_details = f"Created batch of {count} configs with prefix '{prefix}'. Successfully created {completed - len(errors)}/{count}."
        audit = AuditLog(
            action="BATCH_CREATE",
            details=audit_details,
            reseller_id=reseller_id
        )
        db.add(audit)
        
        if errors:
            job.status = "FAILED"
            job.error_message = f"Batch completed with {len(errors)} errors. Details: " + ", ".join(errors[:3])
        else:
            job.status = "COMPLETED"
            job.error_message = None
        db.commit()
        
    except Exception as e:
        logger.error(f"Error in batch creation background task: {e}")
        job.status = "FAILED"
        job.error_message = str(e)
        db.commit()
    finally:
        await xui.close()
        db.close()

async def run_bulk_action_task(
    job_id: str,
    reseller_id: int,
    action: str,
    emails: List[str],
    value: Optional[dict]
):
    db = SessionLocal()
    from app.db.models import BackgroundJob, AuditLog, ClientMapping, Settings
    
    job = db.query(BackgroundJob).filter(BackgroundJob.id == job_id).first()
    if not job:
        db.close()
        logger.error(f"Bulk Job {job_id} not found in DB.")
        return
        
    job.status = "RUNNING"
    job.total_tasks = len(emails)
    db.commit()
    
    settings_obj = db.query(Settings).first()
    if not settings_obj or not settings_obj.panel_url or not settings_obj.api_token:
        job.status = "FAILED"
        job.error_message = "Main panel credentials are not configured."
        db.commit()
        db.close()
        return

    xui = XUIClient(settings_obj.panel_url, settings_obj.api_token)
    completed = 0
    errors = []
    
    try:
        for email in emails:
            mapping = db.query(ClientMapping).filter(
                ClientMapping.client_email == email,
                ClientMapping.reseller_id == reseller_id
            ).first()
            
            if not mapping:
                errors.append(f"Client {email} not found in your account.")
                completed += 1
                job.completed_tasks = completed
                job.progress = int((completed / len(emails)) * 100)
                db.commit()
                continue
                
            try:
                if action in ("enable", "disable"):
                    desired_enable = (action == "enable")
                    mapping.is_enabled = desired_enable
                    mapping.sync_status = "PENDING"
                    db.commit()
                    await sync_single_client(mapping.id, "sync")
                    
                elif action == "delete":
                    mapping.sync_status = "PENDING"
                    db.commit()
                    await sync_single_client(mapping.id, "delete")
                    
                elif action == "reset_traffic":
                    success = await xui.reset_client_traffic(email)
                    if not success:
                        raise Exception("Failed to reset traffic usage on panel.")
                        
                elif action == "set_expiry":
                    expiry_time = value.get("expiry_time", 0) if value else 0
                    xui_c = await xui.get_client(email)
                    if not xui_c:
                        raise Exception("Client config not found on panel.")
                    
                    raw_id = xui_c.get("uuid") or xui_c.get("password") or xui_c.get("id")
                    client_id_str = str(raw_id) if raw_id is not None else ""
                    
                    updated_payload = {
                        "id": client_id_str,
                        "email": email,
                        "enable": mapping.is_enabled,
                        "expiryTime": expiry_time,
                        "totalGB": int(xui_c.get("totalGB", 0) or 0),
                        "subId": str(xui_c.get("subId", "")),
                        "flow": str(xui_c.get("flow", "")),
                        "limitIp": int(xui_c.get("limitIp", 0) or 0)
                      }
                    target_inbounds = [int(x) for x in xui_c.get("inboundIds", [mapping.inbound_id]) if x is not None]
                    success = await xui.update_client(email, updated_payload, target_inbounds)
                    if not success:
                        raise Exception("Failed to update expiry on panel.")
                        
                elif action == "set_quota":
                    total_quota = value.get("total", 0) if value else 0
                    xui_c = await xui.get_client(email)
                    if not xui_c:
                        raise Exception("Client config not found on panel.")
                    
                    raw_id = xui_c.get("uuid") or xui_c.get("password") or xui_c.get("id")
                    client_id_str = str(raw_id) if raw_id is not None else ""
                    
                    updated_payload = {
                        "id": client_id_str,
                        "email": email,
                        "enable": mapping.is_enabled,
                        "expiryTime": int(xui_c.get("expiryTime", 0) or 0),
                        "totalGB": total_quota,
                        "subId": str(xui_c.get("subId", "")),
                        "flow": str(xui_c.get("flow", "")),
                        "limitIp": int(xui_c.get("limitIp", 0) or 0)
                    }
                    target_inbounds = [int(x) for x in xui_c.get("inboundIds", [mapping.inbound_id]) if x is not None]
                    success = await xui.update_client(email, updated_payload, target_inbounds)
                    if not success:
                        raise Exception("Failed to update traffic quota on panel.")
                        
                elif action == "change_inbounds":
                    inbound_ids = value.get("inbound_ids", []) if value else []
                    if not inbound_ids:
                        raise Exception("No inbound IDs specified.")
                    
                    xui_c = await xui.get_client(email)
                    if not xui_c:
                        raise Exception("Client config not found on panel.")
                    
                    raw_id = xui_c.get("uuid") or xui_c.get("password") or xui_c.get("id")
                    client_id_str = str(raw_id) if raw_id is not None else ""
                    
                    updated_payload = {
                        "id": client_id_str,
                        "email": email,
                        "enable": mapping.is_enabled,
                        "expiryTime": int(xui_c.get("expiryTime", 0) or 0),
                        "totalGB": int(xui_c.get("totalGB", 0) or 0),
                        "subId": str(xui_c.get("subId", "")),
                        "flow": str(xui_c.get("flow", "")),
                        "limitIp": int(xui_c.get("limitIp", 0) or 0)
                    }
                    
                    mapping.inbound_id = inbound_ids[0]
                    mapping.sync_status = "PENDING"
                    db.commit()
                    
                    success = await xui.update_client(email, updated_payload, inbound_ids)
                    if success:
                        mapping.sync_status = "SYNCED"
                        mapping.sync_error = None
                        mapping.sync_error_code = None
                    else:
                        mapping.sync_status = "FAILED"
                        mapping.sync_error = "Failed to update client inbounds on panel."
                        mapping.sync_error_code = "XUI_API_ERROR"
                        raise Exception("Failed to update inbounds on panel.")
                    db.commit()
                    
            except Exception as ex:
                logger.error(f"Error performing bulk action '{action}' on client {email}: {ex}")
                mapping_check = db.query(ClientMapping).filter(ClientMapping.id == mapping.id).first()
                if mapping_check:
                    mapping_check.sync_status = "FAILED"
                    mapping_check.sync_error = str(ex)
                    mapping_check.sync_error_code = "BULK_ERROR"
                    db.commit()
                errors.append(f"Client {email}: {ex}")
                
            completed += 1
            job.completed_tasks = completed
            job.progress = int((completed / len(emails)) * 100)
            db.commit()
            
            await asyncio.sleep(BATCH_SYNC_DELAY)
            
        audit_details = f"Bulk action '{action}' completed for {len(emails)} configs. Successfully processed {completed - len(errors)}/{len(emails)}."
        audit = AuditLog(
            action=f"BULK_{action.upper()}",
            details=audit_details,
            reseller_id=reseller_id
        )
        db.add(audit)
        
        if errors:
            job.status = "FAILED"
            job.error_message = f"Bulk operation completed with {len(errors)} errors. Details: " + ", ".join(errors[:3])
        else:
            job.status = "COMPLETED"
            job.error_message = None
        db.commit()
        
    except Exception as e:
        logger.error(f"Error in bulk operations background task: {e}")
        job.status = "FAILED"
        job.error_message = str(e)
        db.commit()
    finally:
        await xui.close()
        db.close()

async def run_import_backup_task(
    job_id: str,
    reseller_id: int,
    clients_list: List[dict],
    mode: str
):
    import uuid
    db = SessionLocal()
    from app.db.models import BackgroundJob, AuditLog, ClientMapping, Settings, Reseller
    
    job = db.query(BackgroundJob).filter(BackgroundJob.id == job_id).first()
    if not job:
        db.close()
        logger.error(f"Import Job {job_id} not found in DB.")
        return
        
    job.status = "RUNNING"
    job.total_tasks = len(clients_list)
    db.commit()
    
    settings_obj = db.query(Settings).first()
    if not settings_obj or not settings_obj.panel_url or not settings_obj.api_token:
        job.status = "FAILED"
        job.error_message = "Main panel credentials are not configured."
        db.commit()
        db.close()
        return

    xui = XUIClient(settings_obj.panel_url, settings_obj.api_token)
    completed = 0
    errors = []
    
    try:
        reseller = db.query(Reseller).filter(Reseller.id == reseller_id).first()
        allowed_inbounds = {int(x) for x in reseller.inbound_ids.split(",") if x.strip()} if reseller and reseller.inbound_ids else set()

        for c in clients_list:
            email = c.get("email")
            if not email:
                completed += 1
                job.completed_tasks = completed
                job.progress = int((completed / len(clients_list)) * 100)
                db.commit()
                continue
                
            inbound_ids = c.get("inbound_ids", [])
            if not inbound_ids:
                inbound_ids = [c.get("inbound_id")] if c.get("inbound_id") else []
                
            target_inbounds = [ib for ib in inbound_ids if ib in allowed_inbounds]
            if not target_inbounds:
                if allowed_inbounds:
                    target_inbounds = [list(allowed_inbounds)[0]]
                else:
                    errors.append(f"Client {email}: No allowed inbounds configured for reseller.")
                    completed += 1
                    job.completed_tasks = completed
                    job.progress = int((completed / len(clients_list)) * 100)
                    db.commit()
                    continue

            existing = db.query(ClientMapping).filter(ClientMapping.client_email == email).first()
            action = "create"
            client_uuid = c.get("id") or str(uuid.uuid4())
            sub_id = c.get("sub_id") or uuid.uuid4().hex[:16]
            is_enabled = bool(c.get("enable", True))
            mapping_id = None
            
            if existing:
                if mode == "SKIP":
                    completed += 1
                    job.completed_tasks = completed
                    job.progress = int((completed / len(clients_list)) * 100)
                    db.commit()
                    continue
                    
                elif mode == "REPLACE":
                    if existing.reseller_id != reseller_id:
                        errors.append(f"Client {email}: Belongs to another reseller.")
                        completed += 1
                        job.completed_tasks = completed
                        job.progress = int((completed / len(clients_list)) * 100)
                        db.commit()
                        continue
                    action = "update"
                    existing.client_uuid = client_uuid
                    existing.inbound_id = target_inbounds[0]
                    existing.is_enabled = is_enabled
                    existing.sync_status = "PENDING"
                    db.commit()
                    mapping_id = existing.id
                    
                elif mode == "RENAME":
                    suffix = generate_fixed_suffix(4)
                    email = f"{email}-{suffix}"
                    action = "create"
                    
                    mapping = ClientMapping(
                        client_email=email,
                        client_uuid=client_uuid,
                        sub_id=sub_id,
                        inbound_id=target_inbounds[0],
                        reseller_id=reseller_id,
                        is_enabled=is_enabled,
                        sync_status="PENDING"
                    )
                    db.add(mapping)
                    db.commit()
                    db.refresh(mapping)
                    mapping_id = mapping.id
            else:
                mapping = ClientMapping(
                    client_email=email,
                    client_uuid=client_uuid,
                    sub_id=sub_id,
                    inbound_id=target_inbounds[0],
                    reseller_id=reseller_id,
                    is_enabled=is_enabled,
                    sync_status="PENDING"
                )
                db.add(mapping)
                db.commit()
                db.refresh(mapping)
                mapping_id = mapping.id
                
            client_payload = {
                "id": client_uuid,
                "email": email,
                "enable": is_enabled,
                "expiryTime": int(c.get("expiry_time", 0) or 0),
                "totalGB": int(c.get("total", 0) or 0),
                "subId": sub_id,
                "flow": str(c.get("flow", "")),
                "limitIp": int(c.get("limit_ip", 0) or 0)
            }
            
            await sync_single_client(mapping_id, action, client_payload, target_inbounds)
            
            completed += 1
            job.completed_tasks = completed
            job.progress = int((completed / len(clients_list)) * 100)
            db.commit()
            
            await asyncio.sleep(BATCH_SYNC_DELAY)
            
        audit_details = f"Imported backup containing {len(clients_list)} configs (Mode: {mode}). Success: {completed - len(errors)}/{len(clients_list)}."
        audit = AuditLog(
            action="IMPORT_BACKUP",
            details=audit_details,
            reseller_id=reseller_id
        )
        db.add(audit)
        
        if errors:
            job.status = "FAILED"
            job.error_message = f"Import completed with {len(errors)} errors. Details: " + ", ".join(errors[:3])
        else:
            job.status = "COMPLETED"
            job.error_message = None
        db.commit()
        
    except Exception as e:
        logger.error(f"Error in import background task: {e}")
        job.status = "FAILED"
        job.error_message = str(e)
        db.commit()
    finally:
        await xui.close()
        db.close()

