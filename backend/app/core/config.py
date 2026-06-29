import os
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    PROJECT_NAME: str = "ApexPanel"
    API_V1_STR: str = "/api"
    SECRET_KEY: str = os.getenv("SECRET_KEY", "super-secret-apex-panel-key-change-me-in-production")
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day
    ALGORITHM: str = "HS256"
    
    # SQLite Database file location
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./apex_panel.db")

    class Config:
        case_sensitive = True

settings = Settings()
