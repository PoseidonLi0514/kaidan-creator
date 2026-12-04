"""集中配置：只从环境变量读取，密钥永远不落前端、不落仓库、不写日志。"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Kaidan Creator API"
    app_version: str = "0.1.0"
    debug: bool = False

    # 数据库：默认落在 backend/kaidan.db
    database_url: str = "sqlite:///./kaidan.db"

    # 允许跨域的前端地址，逗号分隔
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # OpenAI 兼容接口配置（阶段 D 才会真正使用）
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
