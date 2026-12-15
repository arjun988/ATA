from functools import lru_cache
from typing import List, Literal

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    environment: str = "development"
    app_name: str = "A.T.A."
    app_url: str = "http://localhost:3000"
    api_url: str = "http://localhost:8000"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    database_url: str = "postgresql+asyncpg://ata:ata@localhost:5432/ata"
    database_url_sync: str = "postgresql+psycopg://ata:ata@localhost:5432/ata"
    redis_url: str = "redis://localhost:6379/0"

    jwt_secret: str = "dev-only-change-me"
    jwt_access_token_minutes: int = 30
    jwt_refresh_token_days: int = 14
    jwt_algorithm: str = "HS256"
    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = False
    mail_from: str = "A.T.A. <noreply@ata.local>"

    litellm_model: str = "gemini/gemini-flash-latest"
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    gemini_api_key: str = ""
    google_api_key: str = ""  # alias accepted by LiteLLM
    llm_web_search: bool = True  # Gemini Google Search grounding
    # Separate opt-in: an LLM key alone must not trigger embedding requests.
    embedding_provider: Literal["disabled", "gemini"] = "disabled"
    embedding_timeout_seconds: float = Field(default=10, gt=0, le=60)
    vault_semantic_search_enabled: bool = False
    vault_answers_enabled: bool = False
    studio_assistance_enabled: bool = False
    review_answers_enabled: bool = False
    review_answer_model: str = ""
    hearing_adaptive_enabled: bool = False
    hearing_adaptive_model: str = ""

    speech_stt_provider: str = "web_speech"
    speech_tts_provider: str = "browser"
    whisper_model_size: str = "base"
    openai_tts_voice: str = "alloy"
    # Open-source Piper TTS (https://github.com/rhasspy/piper)
    piper_bin: str = ""
    piper_model: str = ""


    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = ""
    sentry_dsn: str = ""
    otel_exporter_otlp_endpoint: str = ""

    upload_dir: str = "./uploads"
    max_upload_mb: int = 20

    # Trust / residency (India-first). Set DATA_ENCRYPTION_KEY or ATA_DATA_ENCRYPTION_KEY.
    data_residency_region: str = Field(default="IN", validation_alias="DATA_RESIDENCY_REGION")
    data_encryption_key: str = Field(
        default="",
        validation_alias=AliasChoices("DATA_ENCRYPTION_KEY", "ATA_DATA_ENCRYPTION_KEY"),
    )  # Fernet key or passphrase

    rate_limit_per_minute: int = 60

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _strip_origins(cls, v: str) -> str:
        return v or ""

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def resolved_gemini_key(self) -> str:
        return (self.gemini_api_key or self.google_api_key or "").strip()

    @property
    def has_llm_provider(self) -> bool:
        return bool(self.openai_api_key or self.anthropic_api_key or self.resolved_gemini_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
