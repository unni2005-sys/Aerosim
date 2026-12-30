from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = BASE_DIR / "data"
DEFAULT_DB_PATH = DEFAULT_DATA_DIR / "aerosim.db"


class Settings(BaseSettings):
    """Application configuration with PostgreSQL migration readiness."""

    app_name: str = "AeroSim Engineering Platform"
    app_version: str = "0.1.0"
    api_prefix: str = "/api"
    database_url: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    data_dir: Path = DEFAULT_DATA_DIR
    models_dir: Path = DEFAULT_DATA_DIR / "models"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    max_upload_size_mb: int = 100

    model_config = SettingsConfigDict(
        env_prefix="AEROSIM_",
        env_file=".env",
        extra="ignore",
    )


settings = Settings()
