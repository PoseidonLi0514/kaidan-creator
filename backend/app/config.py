"""集中配置：只从环境变量读取，密钥永远不落前端、不落仓库、不写日志。"""

from functools import lru_cache
from pathlib import Path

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

    # ---- 监听（部署用；本地不设也照旧跑 127.0.0.1:8000）----
    # 容器里必须 0.0.0.0，否则宿主机反代打不进来。
    host: str = "127.0.0.1"
    port: int = 8000
    # 日志级别：debug / info / warning / error
    log_level: str = "info"

    # 数据库：默认落在 backend/kaidan.db
    database_url: str = "sqlite:///./kaidan.db"
    # SQLite 文件路径，只给运维与备份脚本定位文件用，不参与连接。
    # DATABASE_URL 是 sqlite:/// 形式时以它为准（见 sqlite_file）。
    database_path: str = "./kaidan.db"

    # 允许跨域的前端地址，逗号分隔
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # ---- 接口鉴权（可选）----
    # 留空 = 关闭鉴权，所有接口行为与本机开发时完全一致。
    # 填了 = /api/* 必须带 Authorization: Bearer <API_TOKEN>，/api/health 与 OPTIONS 预检例外。
    # 值只从这里读，不回传前端、不写日志。
    api_token: str = ""

    # OpenAI 兼容接口配置（阶段 D 才会真正使用）
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def log_level_upper(self) -> str:
        """uvicorn 只认大写级别名；写错就退回 INFO，不让服务起不来。"""
        level = self.log_level.strip().upper()
        return level if level in {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"} else "INFO"

    @property
    def sqlite_file(self) -> Path | None:
        """解析出 SQLite 数据文件的绝对路径；非 SQLite 部署返回 None。

        优先用 DATABASE_URL（真正决定连哪个库），URL 不是 sqlite 时退回 DATABASE_PATH。
        """
        prefix = "sqlite:///"
        if self.database_url.startswith(prefix):
            return Path(self.database_url[len(prefix) :]).expanduser().resolve()
        if self.database_url.startswith("sqlite://"):
            return None  # 内存库或特殊形式，没有文件可备份
        return Path(self.database_path).expanduser().resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
