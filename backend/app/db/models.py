from datetime import datetime
from sqlalchemy import Column, Integer, String, Boolean, BigInteger, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.db.session import Base

class Settings(Base):
    __tablename__ = "settings"

    id = Column(Integer, primary_key=True, index=True)
    panel_url = Column(String, nullable=False, default="")
    api_token = Column(String, nullable=False, default="")
    system_name = Column(String, nullable=False, default="ApexPanel")
    subscription_domain = Column(String, nullable=True)
    subscription_client_domain = Column(String, nullable=True, default="")
    subscription_web_url = Column(String, nullable=True, default="")
    subscription_ssl_cert = Column(String, nullable=True, default="")
    subscription_ssl_key = Column(String, nullable=True, default="")
    subscription_path = Column(String, nullable=True, default="sub")
    
    http_port = Column(Integer, nullable=False, default=80)
    https_port = Column(Integer, nullable=False, default=443)
    secret_key = Column(String, nullable=False, default="")
    domain = Column(String, nullable=False, default="")
    certbot_email = Column(String, nullable=False, default="")
    ssl_cert = Column(String, nullable=False, default="")
    ssl_key = Column(String, nullable=False, default="")
    staging = Column(Boolean, nullable=False, default=False)
    
    allowed_expiry_days = Column(String, nullable=True, default="[1, 3, 7, 15, 30, 60, 90, 180, 365, 0]")
    allowed_traffic_gb = Column(String, nullable=True, default="[1, 5, 10, 20, 30, 50, 100, 200, 500, 0]")
    allowed_ip_limits = Column(String, nullable=True, default="[1, 2, 3, 4, 5, 10, 0]")


class Reseller(Base):
    __tablename__ = "resellers"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    is_superadmin = Column(Boolean, default=False)
    
    traffic_limit = Column(BigInteger, default=0)
    archived_traffic = Column(BigInteger, default=0) # Added for saving deleted/reset traffic
    client_limit = Column(Integer, default=0)
    expiry_date = Column(DateTime, nullable=True)
    
    inbound_ids = Column(String, nullable=True, default="")
    
    clients = relationship("ClientMapping", back_populates="reseller", cascade="all, delete-orphan")

class ClientMapping(Base):
    __tablename__ = "client_mappings"

    id = Column(Integer, primary_key=True, index=True)
    client_email = Column(String, unique=True, index=True, nullable=False)
    client_uuid = Column(String, index=True, nullable=False)
    sub_id = Column(String, unique=True, index=True, nullable=True)
    inbound_id = Column(Integer, nullable=False)
    
    reseller_id = Column(Integer, ForeignKey("resellers.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    is_enabled = Column(Boolean, default=True, nullable=False)
    sync_status = Column(String, default="SYNCED", nullable=False)
    sync_error = Column(String, nullable=True)
    sync_error_code = Column(String, nullable=True)

    reseller = relationship("Reseller", back_populates="clients")

class News(Base):
    __tablename__ = "news"

    id = Column(Integer, primary_key=True, index=True)
    message = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(DateTime, default=datetime.utcnow, index=True)
    action = Column(String, nullable=False)
    details = Column(String, nullable=True)
    reseller_id = Column(Integer, ForeignKey("resellers.id", ondelete="CASCADE"), nullable=False)

    reseller = relationship("Reseller")

class BackgroundJob(Base):
    __tablename__ = "background_jobs"

    id = Column(String, primary_key=True, index=True)
    status = Column(String, default="PENDING", nullable=False)
    progress = Column(Integer, default=0, nullable=False)
    total_tasks = Column(Integer, default=0, nullable=False)
    completed_tasks = Column(Integer, default=0, nullable=False)
    error_message = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    reseller_id = Column(Integer, ForeignKey("resellers.id", ondelete="CASCADE"), nullable=False)

    reseller = relationship("Reseller")
