from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=str(BASE_DIR / ".env"), extra="ignore")

    MONGO_URL: str = "mongodb://localhost:27017"
    MONGO_DB: str = "chaincert"
    SECRET_KEY: str = "dev-secret-change-me"
    JWT_EXPIRE_MINUTES: int = 720
    CHAIN_MODE: str = "auto"
    RPC_URL: str = "http://127.0.0.1:8545"
    CHAIN_ID: int = 31337
    DEPLOYMENT_FILE: str = "../shared/deployments/31337.json"
    ADMIN_PRIVATE_KEY: str = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
    ADMIN_EMAIL: str = "admin@chaincert.local"
    ADMIN_PASSWORD: str = "admin123"
    PINATA_JWT: str = ""
    IPFS_GATEWAY: str = "https://gateway.pinata.cloud/ipfs"
    PUBLIC_APP_URL: str = "http://localhost:5180"
    CORS_ORIGINS: str = "http://localhost:5180"
    LLM_PROVIDER: str = "nvidia"
    LLM_BASE_URL: str = "https://integrate.api.nvidia.com/v1"
    LLM_MODEL: str = "nvidia/nemotron-3-ultra-550b-a55b"
    LLM_API_KEY: str = ""
    LLM_KEY_FILE: str = "../.key"
    PROJECT_DOC_PATH: str = "../ChainCert — Complete Project Document.md"

    @model_validator(mode="after")
    def _resolve_paths(self):
        for f in ("DEPLOYMENT_FILE", "LLM_KEY_FILE", "PROJECT_DOC_PATH"):
            p = Path(getattr(self, f))
            if not p.is_absolute():
                p = (BASE_DIR / p).resolve()
            setattr(self, f, str(p))
        return self


settings = Settings()
