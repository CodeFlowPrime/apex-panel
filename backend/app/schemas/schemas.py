from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field

# Auth schemas
class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    username: Optional[str] = None

class LoginInput(BaseModel):
    username: str
    password: str

# Settings schemas
class SettingsBase(BaseModel):
    panel_url: str
    api_token: str
    system_name: str = "ApexPanel"
    subscription_domain: Optional[str] = None
    subscription_client_domain: Optional[str] = None
    subscription_web_url: Optional[str] = None
    subscription_ssl_cert: Optional[str] = ""
    subscription_ssl_key: Optional[str] = ""
    subscription_path: Optional[str] = "sub"
    
    # New fields
    http_port: Optional[int] = 80
    https_port: Optional[int] = 443
    secret_key: Optional[str] = ""
    domain: Optional[str] = ""
    certbot_email: Optional[str] = ""
    ssl_cert: Optional[str] = ""
    ssl_key: Optional[str] = ""
    staging: Optional[bool] = False
    
    # Reseller Rules
    allowed_expiry_days: Optional[str] = "[1, 3, 7, 15, 30, 60, 90, 180, 365, 0]"
    allowed_traffic_gb: Optional[str] = "[1, 5, 10, 20, 30, 50, 100, 200, 500, 0]"
    allowed_ip_limits: Optional[str] = "[1, 2, 3, 4, 5, 10, 0]"


class SettingsOut(SettingsBase):
    id: int

    class Config:
        from_attributes = True

# Reseller schemas
class ResellerBase(BaseModel):
    username: str
    is_active: bool = True
    traffic_limit: int = 0  # In bytes. 0 = unlimited.
    client_limit: int = 0    # Max client count. 0 = unlimited.
    expiry_date: Optional[datetime] = None
    inbound_ids: Optional[str] = ""  # Comma-separated list of inbound IDs

class ResellerCreate(ResellerBase):
    password: str

class ResellerUpdate(BaseModel):
    password: Optional[str] = None
    is_active: Optional[bool] = None
    traffic_limit: Optional[int] = None
    client_limit: Optional[int] = None
    expiry_date: Optional[datetime] = None
    inbound_ids: Optional[str] = None

class SuperAdminUpdate(BaseModel):
    username: Optional[str] = None
    password: Optional[str] = None

class ResellerOut(ResellerBase):
    id: int
    is_superadmin: bool
    traffic_used: int = 0  # Calculated dynamically from live client usage
    client_count: int = 0  # Calculated dynamically from mappings
    online_count: int = 0  # Number of online clients belonging to this reseller

    class Config:
        from_attributes = True

# Client/Config schemas
class ClientCreate(BaseModel):
    email: str
    id: str = Field(description="UUID for VMess/VLESS, password for Trojan")
    enable: bool = True
    expiry_time: int = 0  # Timestamp in ms. 0 = unlimited.
    total: int = 0        # In bytes. 0 = unlimited.
    sub_id: str = ""      # Subscription identifier
    flow: str = ""        # Flow (e.g., xtls-rprx-vision)
    inbound_ids: List[int] # Target inbounds
    limit_ip: int = 0     # IP limit (0 = unlimited)

class ClientUpdate(BaseModel):
    enable: bool
    expiry_time: int
    total: int
    sub_id: str
    flow: str
    inbound_ids: List[int]
    limit_ip: int

class ClientOut(BaseModel):
    email: str
    id: str  # UUID/Password
    enable: bool
    expiry_time: int
    total: int
    sub_id: str
    flow: str
    inbound_ids: List[int]
    limit_ip: int = 0
    reseller_username: Optional[str] = None
    
    # Live stats
    up: int = 0
    down: int = 0
    total_used: int = 0
    is_online: bool = False
    sync_status: str = "SYNCED"
    sync_error: Optional[str] = None

# News schemas
class NewsBase(BaseModel):
    message: str

class NewsCreate(NewsBase):
    pass

class NewsOut(NewsBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True

# Dashboard Stats schemas
class SuperAdminStats(BaseModel):
    total_resellers: int
    total_clients: int
    total_onlines: int
    total_traffic_limit: int
    total_traffic_used: int
    panel_connected: bool

class ResellerStats(BaseModel):
    username: str
    is_active: bool
    traffic_limit: int
    traffic_used: int
    client_limit: int
    client_count: int
    expiry_date: Optional[datetime]
    panel_connected: bool
    online_count: int
    subscription_path: Optional[str] = "sub"
    subscription_domain: Optional[str] = None
    subscription_client_domain: Optional[str] = None
    
    # Reseller Rules
    allowed_expiry_days: Optional[str] = "[1, 3, 7, 15, 30, 60, 90, 180, 365, 0]"
    allowed_traffic_gb: Optional[str] = "[1, 5, 10, 20, 30, 50, 100, 200, 500, 0]"
    allowed_ip_limits: Optional[str] = "[1, 2, 3, 4, 5, 10, 0]"

# Bulk operations
class BulkStatusInput(BaseModel):
    emails: List[str]
    enable: bool

class BulkDeleteInput(BaseModel):
    emails: List[str]

class BulkActionInput(BaseModel):
    action: str  # enable, disable, delete, reset_traffic, set_expiry, set_quota, change_inbounds
    emails: List[str]
    value: Optional[dict] = None

class ClientBatchCreate(BaseModel):
    prefix: Optional[str] = ""
    count: int = Field(..., ge=1, le=50)
    enable: bool = True
    expiry_time: int = 0
    total: int = 0
    flow: str = ""
    inbound_ids: List[int]
    limit_ip: int = 0

class BackgroundJobOut(BaseModel):
    id: str
    status: str
    progress: int
    total_tasks: int
    completed_tasks: int
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
