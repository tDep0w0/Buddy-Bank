from supabase import Client, create_client
from pydantic_settings import BaseSettings, SettingsConfigDict

_REQUIRED_VARS = (
    "DB_USER",
    "DB_PASSWORD",
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "SUPABASE_URL",
    "SUPABASE_KEY",
    "OPENROUTER_API_KEY",
)


class Settings(BaseSettings):
    DB_USER: str = ""
    DB_PASSWORD: str = ""
    DB_HOST: str = ""
    DB_PORT: str = ""
    DB_NAME: str = ""
    SUPABASE_URL: str = ""
    SUPABASE_KEY: str = ""
    OPENROUTER_API_KEY: str = ""

    @property
    def ASYNC_DATABASE_URI(self) -> str:
        return f"postgresql+asyncpg://{self.DB_USER}:{self.DB_PASSWORD}@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}?ssl=require"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


def _validate_required(settings: Settings) -> None:
    missing = [name for name in _REQUIRED_VARS if not getattr(settings, name)]
    if missing:
        raise RuntimeError(
            "Missing required environment variables: "
            + ", ".join(missing)
            + ". Copy backend/.env.example to backend/.env and fill in the values."
        )


settings = Settings()
_validate_required(settings)

supabase: Client = create_client(settings.SUPABASE_URL, settings.SUPABASE_KEY)
