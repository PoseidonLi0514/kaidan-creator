# Kaidan Creator 后端镜像。
# 构建（在 backend/ 下）：  docker build -t kaidan-backend:local .
# 运行见 backend/docker-compose.yml 与 docs/DEPLOY_BACKEND.md。
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# 依赖单独一层：requirements.txt 没变就复用缓存，改代码不必重装依赖
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py ./
COPY app ./app
COPY tools ./tools

# 数据目录：SQLite 库与 AI 运行时设置都落这里，挂卷后重建容器不丢。
# 目录属主给运行用户，容器内进程不是 root。
ENV DATA_DIR=/data
RUN useradd --create-home --uid 10001 kaidan \
    && mkdir -p "$DATA_DIR" \
    && chown -R kaidan:kaidan /app "$DATA_DIR"
USER kaidan

# 容器里必须 0.0.0.0，否则宿主机反代打不进来。
# 注意 sqlite:// 后是四个斜杠：相对路径 ./x 在容器里没有意义，一律绝对路径。
ENV HOST=0.0.0.0 \
    PORT=8000 \
    LOG_LEVEL=info \
    DATABASE_URL=sqlite:////data/kaidan.db \
    DATABASE_PATH=/data/kaidan.db \
    AI_SETTINGS_PATH=/data/ai_settings.json

EXPOSE 8000
VOLUME ["/data"]

# 健康检查直接用 Python 标准库，镜像里不额外装 curl。
# /api/health 返回 200 且 database.ok=true 才算通过（探针内部已 SELECT 1）。
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import json,urllib.request,sys;\
r=urllib.request.urlopen('http://127.0.0.1:8000/api/health',timeout=4);\
sys.exit(0 if r.status==200 and json.load(r).get('database',{}).get('ok') else 1)"

# 走 main.py 的 __main__：监听地址/端口/日志级别读环境变量（见 app/config.py）。
CMD ["python", "main.py"]
