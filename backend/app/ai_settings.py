"""AI 运行时可调设置（不含密钥）。

密钥只从环境变量 / .env 读，任何接口都不返回、不写日志、不落这个文件。
这里只存 base_url、model、temperature、max_tokens、timeout。
"""

import json
import os
import tempfile
from pathlib import Path
from threading import RLock

from pydantic import BaseModel, Field

from .config import settings as env_settings

# 默认为 backend/ai_settings.json，与历史行为一致。
# 容器部署时用 AI_SETTINGS_PATH 指到数据卷，否则重建容器这份设置就没了。
STORE_PATH = Path(
    os.environ.get("AI_SETTINGS_PATH") or Path(__file__).resolve().parent.parent / "ai_settings.json"
).expanduser()
# 用可重入锁：save() 持锁时会调用 load()，普通 Lock 会自锁死
_lock = RLock()


class AiRuntimeSettings(BaseModel):
    base_url: str = Field(default_factory=lambda: env_settings.openai_base_url)
    model: str = Field(default_factory=lambda: env_settings.openai_model)
    temperature: float = Field(default=0.9, ge=0, le=2)
    max_tokens: int = Field(default=2000, ge=256, le=8192)
    timeout_seconds: int = Field(default=60, ge=5, le=600)


def load() -> AiRuntimeSettings:
    with _lock:
        if STORE_PATH.exists():
            try:
                raw = json.loads(STORE_PATH.read_text(encoding="utf-8"))
                return AiRuntimeSettings(**raw)
            except (json.JSONDecodeError, ValueError):
                # 文件损坏就回到环境变量默认值，不让服务起不来
                return AiRuntimeSettings()
        return AiRuntimeSettings()


def save(patch: dict) -> AiRuntimeSettings:
    with _lock:
        current = load().model_dump()
        current.update({k: v for k, v in patch.items() if v is not None})
        updated = AiRuntimeSettings(**current)
        STORE_PATH.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(updated.model_dump(), ensure_ascii=False, indent=2)
        # 原子写入：先写同目录临时文件再 os.replace，防止并发或中途中断破坏配置
        fd, tmp_path = tempfile.mkstemp(
            dir=STORE_PATH.parent, prefix=f".{STORE_PATH.name}.", suffix=".tmp"
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(payload)
            os.replace(tmp_path, STORE_PATH)
        except Exception:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
            raise
        return updated


def api_key() -> str:
    return env_settings.openai_api_key.strip()


def key_source() -> str:
    """给前端一个可读的来源说明，绝不返回密钥本身。"""
    if api_key():
        return "环境变量 OPENAI_API_KEY"
    return "未配置"


def is_configured() -> bool:
    return bool(api_key())
