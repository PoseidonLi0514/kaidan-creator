# 后端部署（Kaidan Creator API）

本文只讲**后端**怎么上线：镜像怎么构建、数据放哪、环境变量怎么给、反代怎么配、上线怎么自检。
前端仍然由 GitHub Pages 托管，切到后端模式的做法见文末「线上前端怎么切后端模式」。

- 服务形态：单进程 FastAPI + 单文件 SQLite
- 代码位置：`backend/`
- 健康检查：`GET /api/health`
- 镜像构建上下文：`backend/`（`Dockerfile`、`.dockerignore`、`docker-compose.yml` 都在这里）

> 路径一律相对仓库根 `kaidan-creator/`。文档里的命令可直接复制执行。

---

## 0. 为什么不用 Alembic

现在建表靠 `Base.metadata.create_all()`（`backend/main.py:49`），够用：表结构稳定、只有一个人在跑、库可以随时从备份恢复。
引入 Alembic 意味着多一个迁移版本目录、多一套 `alembic upgrade head` 的启动顺序，收益要到「线上表结构需要演进且不能丢数据」时才成立。

**当前决定：不引入。** 表结构真要改的时候，按这个顺序做（不装新依赖也能走完）：

1. `python tools/backup_db.py` 打一份快照（见第 3 节）
2. 改 `app/models.py`
3. 对线上库手工执行 `ALTER TABLE`（SQLite 支持 `ADD COLUMN` / `RENAME COLUMN`）
4. 重启服务；`create_all()` 只补新表，不动已有表

真到需要回滚某次结构变更、或多人同时改表的那天，再引 Alembic —— 那时它是必需品，不是现在。

---

## 1. 方案 A：Docker + Compose（推荐）

### 1.1 前置

- Docker Engine 20.10+（带 Compose v2：`docker compose version` 能出版本号）
- 一个能解析到服务器的域名，例如 `api.example.com`
- 对外开放 80 / 443，**不要**对外开 8000

### 1.2 准备 .env

```bash
cd backend
cp .env.example .env
```

然后只改**值**，键名不动。Compose 会用这个 `.env` 做两件事：给 `docker-compose.yml` 里的 `${VAR}` 插值；把 `environment` 段落里的项注入容器。
容器内的 `HOST` / `PORT` / `DATABASE_URL` / `DATABASE_PATH` / `AI_SETTINGS_PATH` 由 compose 文件**显式写死**，`.env` 里这几项改不动容器 —— 这是故意的，避免改错导致数据落到容器临时层。

线上至少要改这 3 项：

```ini
# 前端线上地址，逗号分隔。后端开了 allow_credentials=True，所以不能用 *
CORS_ORIGINS=https://nanamitouko0219.github.io

# 密钥只写在 .env 里；留空 = AI 接口返回 503，服务照常启动
OPENAI_API_KEY=sk-...

# 生产用 warning 就够，info 会把每个请求都打出来
LOG_LEVEL=warning
```

`.env` 已被 `.gitignore` 忽略（`.gitignore:2`），`.dockerignore` 也排除了它 —— **它不会进镜像，也不会进仓库**。

### 1.3 构建与启动

```bash
cd backend
cp .env.example .env             # 先准备 .env，改 CORS_ORIGINS 等
docker compose up -d --build     # 构建镜像 + 启动
docker compose ps                # STATUS 要看到 (healthy)
docker compose logs -f api       # 跟日志
```

> 这一步**未在本机跑通过**（原因见 6.B）。首次执行时重点看两处：`pip install` 是否报网络错误、
> 以及 `docker compose ps` 的 STATUS 是否真到 `(healthy)`（`start_period` 15s，起来后等半分钟再看）。

镜像构建要点（见 `backend/Dockerfile`）：

- 基础镜像 `python:3.11-slim`；依赖单独一层，改代码不必重装 pip
- 非 root 运行（uid 10001）
- `HEALTHCHECK` 用 Python 标准库打 `/api/health`，要求 HTTP 200 **且** `database.ok=true`
- `CMD ["python", "main.py"]` 走 `main.py` 的 `__main__`，监听地址/端口/日志级别由环境变量决定

### 1.4 数据卷

```yaml
volumes:
  - kaidan-data:/data
```

容器内 `/data` 下会有这三样东西，重建容器不丢（**本机未实测**，见 6.B）：

| 文件 | 内容 | 由谁决定 |
| --- | --- | --- |
| `/data/kaidan.db` | SQLite 数据库 | `DATABASE_URL=sqlite:////data/kaidan.db` |
| `/data/ai_settings.json` | AI 非密钥设置（温度、超时等） | `AI_SETTINGS_PATH=/data/ai_settings.json` |
| `/data/backups/` | 数据库快照 | 备份脚本 `--out-dir` |

查看卷在宿主机的位置：

```bash
docker volume inspect kaidan-data --format '{{.Mountpoint}}'
```

备份 / 迁移只要打包这个目录。**重建容器前先备份**（见第 3 节）。

### 1.5 端口暴露

`docker-compose.yml` 里绑的是 `127.0.0.1:8000:8000`：

- 宿主机回环上的 8000 给 nginx 用
- 公网访问不进来，所有入口强制走反代

要在没有 nginx 的机器上直连，才改成 `"0.0.0.0:8000:8000"`，并自己确认防火墙。**不要**在有反代的情况下这么写，否则 8000 是明文裸奔。

### 1.6 静态校验 compose 文件

```bash
cd backend
docker compose config
```

能输出完整解析结果（含插值后的环境变量、健康检查、卷映射）就说明文件合法。
本机的实际输出见 6.A.1。注意这一步只校验文件语法和插值，**不代表镜像能构建、容器能起来**（见 6.B）。

---

## 2. 方案 B：systemd + nginx（没有 Docker 时）

### 2.1 装依赖

```bash
cd backend
python3 -m venv .venv
./.venv/bin/pip install -r requirements.txt
```

### 2.2 放代码与数据

假设代码在 `/opt/kaidan-creator`，数据在 `/var/lib/kaidan`：

```bash
sudo mkdir -p /var/lib/kaidan
sudo chown -R kaidan:kaidan /var/lib/kaidan /opt/kaidan-creator
```

`/opt/kaidan-creator/backend/.env`：

```ini
HOST=127.0.0.1
PORT=8000
LOG_LEVEL=warning
DEBUG=false
DATABASE_URL=sqlite:////var/lib/kaidan/kaidan.db
DATABASE_PATH=/var/lib/kaidan/kaidan.db
AI_SETTINGS_PATH=/var/lib/kaidan/ai_settings.json
CORS_ORIGINS=https://nanamitouko0219.github.io
OPENAI_API_KEY=sk-...
```

> `sqlite:///` 后面是**四个**斜杠才是绝对路径：三个是固定前缀，第四个是路径开头的 `/`。
> `sqlite:///./kaidan.db` 是相对当前工作目录，systemd 下工作目录变了库就"丢"了 —— 这是最常见的踩坑点。

### 2.3 systemd 单元

`/etc/systemd/system/kaidan-api.service`：

```ini
[Unit]
Description=Kaidan Creator API
After=network.target

[Service]
Type=simple
User=kaidan
Group=kaidan
WorkingDirectory=/opt/kaidan-creator/backend
ExecStart=/opt/kaidan-creator/backend/.venv/bin/python main.py
Restart=always
RestartSec=3
# 密钥从 .env 读，不进 unit 文件（unit 文件在 /etc 里，容易被备份工具抄走）
EnvironmentFile=/opt/kaidan-creator/backend/.env
# 收紧权限：只允许写自己的数据目录
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/kaidan

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now kaidan-api
sudo systemctl status kaidan-api --no-pager
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/health   # 期望 200
journalctl -u kaidan-api -f
```

### 2.4 nginx 反代

仓库里有现成配置：[`docs/deploy/nginx-kaidan-api.conf`](deploy/nginx-kaidan-api.conf)。复制到服务器后：

```bash
sudo cp docs/deploy/nginx-kaidan-api.conf /etc/nginx/sites-available/kaidan-api.conf
sudo ln -sf /etc/nginx/sites-available/kaidan-api.conf /etc/nginx/sites-enabled/
# 先把 server_name 和证书路径改成你的真实域名
sudo nano /etc/nginx/sites-available/kaidan-api.conf
sudo nginx -t && sudo nginx -s reload
```

配置里做了这几件容易漏的事：

| 位置 | 为什么 |
| --- | --- |
| `listen 80` 只保留 `/.well-known/acme-challenge/`，其余 301 到 443 | 前端在 https，后端也必须 https，否则浏览器按混合内容拦掉 |
| `location = /api/health` 单独一段并 `access_log off` | 探针高频打，别把磁盘写满 |
| `location = /api/generate` 里 `proxy_buffering off` | SSE 流式生成，开缓冲会导致前端等整段生成完才收到第一个字 |
| `/api/generate` 的 `proxy_read_timeout 300s` | 长文生成可能跑几分钟，默认 60s 会中途 504 |
| `client_max_body_size 2m` | 怪谈是纯文本，2m 足够；调大只是让人更容易打满内存 |
| `server_tokens off` | 不在响应头里暴露 nginx 版本 |
| `location / { return 404; }` | 非 `/api/` 路径没有对应服务，别让扫描器探出结构 |

### 2.5 HTTPS 证书

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.example.com
# certbot 会自动改写 ssl_certificate 路径并配好续期
sudo systemctl list-timers | grep certbot     # 确认续期定时器在
```

---

## 3. 数据库备份与恢复

脚本：`backend/tools/backup_db.py`（只用标准库 `sqlite3`，不引入新依赖）。

### 3.1 为什么不能直接 `cp kaidan.db`

SQLite 写入是「先改 page、再写 journal/WAL」。`cp` 是逐字节拷文件，可能刚好抄下「新页已写、旧页还没被替换」的中间态 —— 拿到一个自相矛盾的库。
更要命的是 `-wal` / `-shm` 旁文件不和主文件同时拷，事务链就断了。

本机实测（WAL 模式，2 行数据）：

```
源库行数: 2
旁文件: [('src.db', 4096), ('src.db-shm', 32768), ('src.db-wal', 20632)]
cp 副本报错: OperationalError no such table: stories
backup 副本行数: 2
backup integrity: ok
```

副本连表都不见了，而且**不会报"文件损坏"**，是直接告诉你表不存在 —— 等真出事才发现备份是空的，就晚了。

脚本走 `sqlite3` 的在线备份 API（`source.backup(dest)`）：引擎自己串行化读写，拿到的是某一时刻的一致快照，**服务不用停**。

### 3.2 打快照

```bash
cd backend
python tools/backup_db.py                    # 备份一次，保留最近 7 份
python tools/backup_db.py --keep 30          # 保留最近 30 份
python tools/backup_db.py --list             # 列出已有快照
```

Docker 部署时在容器里跑（库在数据卷上）：

```bash
docker compose exec api python tools/backup_db.py --out-dir /data/backups --keep 7
```

> 这条**未在本机验证**（本机拉不到镜像，见 6.B）。脚本本身的行为已在裸机对真实库跑通（见 6.A.6 / 6.A.7），
> 容器内只是换了路径和用户，跑之前先用 `docker compose exec api ls -l /data` 确认 `/data` 可写、属主是 `kaidan`。

文件名带时间戳 `kaidan-YYYYmmdd-HHMMSS.db`；同一秒连跑两次会加 `-1` 后缀，不覆盖前一份。

### 3.3 恢复步骤

**普通部署（systemd）**

```bash
sudo systemctl stop kaidan-api                    # 1. 停服务
cd /opt/kaidan-creator/backend
python tools/backup_db.py --list                  # 2. 确认要恢复哪一份
python tools/backup_db.py --restore ~/kaidan-20261204-164226.db   # 3. 替换文件
sudo systemctl start kaidan-api                   # 4. 启动
curl -sS http://127.0.0.1:8000/api/health         # 5. 校验：HTTP 200 且 database.ok=true
curl -sS http://127.0.0.1:8000/api/stories | head #    再核对行数/内容
```

**Docker（服务不用真的停，但推荐停）**

```bash
docker compose stop api
docker compose run --rm api python tools/backup_db.py --restore /data/backups/kaidan-20261204-164226.db
docker compose start api
docker compose ps          # 等 healthy
```

`--restore` 做了这些事，出错时不会把你坑死：

1. 先校验快照本身（`PRAGMA integrity_check`），坏快照直接拒绝恢复
2. 把当前库另存为 `kaidan-before-restore-<时间戳>.db`（恢复错了有退路）
3. 打印恢复前的每张表行数
4. 清掉 `-journal` / `-wal` / `-shm` 旁文件（否则新文件会被旧日志回滚）
5. 覆盖主文件，再跑一次 `integrity_check`
6. 打印恢复后行数，与快照记录不一致就 `exit 2`

退出码：`0` 成功 / `1` 参数或文件错误 / `2` 校验失败。

### 3.4 定时备份

crontab（每天 3:20，保留 30 份）：

```cron
20 3 * * * cd /opt/kaidan-creator/backend && ./.venv/bin/python tools/backup_db.py --keep 30 >> /var/log/kaidan-backup.log 2>&1
```

Docker 部署：

```cron
20 3 * * * cd /opt/kaidan-creator/backend && docker compose exec -T api python tools/backup_db.py --out-dir /data/backups --keep 30 >> /var/log/kaidan-backup.log 2>&1
```

`-T` 是必须的（没有 TTY 的 cron 环境里不加会报 "the input device is not a TTY"）。

**备份要落到容器卷之外。** 数据卷和库在同一块盘上，盘坏了备份一起没。定期把 `/data/backups` 同步到别处（`rsync` / 对象存储）。

---

## 4. 上线自检清单

按顺序打勾，任何一项不过都先别对外宣布上线。

```bash
# 1. 健康检查 200，且 database.ok = true
curl -sS -o /dev/null -w '%{http_code}\n' https://api.example.com/api/health
curl -sS https://api.example.com/api/health
#   期望：{"status":"ok", ..., "database":{"ok":true,"error":null}, ...}

# 2. 业务接口通（空库返回 []，不是 500）
curl -sS -o /dev/null -w '%{http_code}\n' https://api.example.com/api/stories

# 3. AI 未配置时返回 503，而不是崩
curl -sS -X POST https://api.example.com/api/generate \
  -H 'Content-Type: application/json' -d '{"mode":"random"}' -w '\nHTTP %{http_code}\n'
#   期望：HTTP 503 + {"code":"ai_not_configured", ...}

# 4. 跨域对线上前端放行（预检 200 + 有 allow-origin）
curl -sS -i -X OPTIONS https://api.example.com/api/stories \
  -H 'Origin: https://nanamitouko0219.github.io' \
  -H 'Access-Control-Request-Method: POST' | grep -iE '^(HTTP|access-control)'

# 5. 日志里没有密钥
docker compose logs api | grep -c 'sk-'          # 期望 0
journalctl -u kaidan-api | grep -c 'sk-'         # systemd 部署时用这条
```

| # | 检查项 | 通过标准 |
| --- | --- | --- |
| 1 | 健康检查 | `GET /api/health` → 200 且 `database.ok=true` |
| 2 | 业务接口 | `GET /api/stories` → 200（`[]` 也算通） |
| 3 | AI 未配置不崩 | `POST /api/generate` → 503 + `ai_not_configured`，随后 `/api/health` 仍 200 |
| 4 | CORS | 允许的源有 `access-control-allow-origin`；不允许的源没有 |
| 5 | 日志无密钥 | 日志里 `grep -c 'sk-'` 为 0 |
| 6 | 端口暴露 | 外部扫 8000 不通；只有 80/443 可达 |
| 7 | 数据卷 | `docker compose exec api ls -l /data` 能看 `kaidan.db` |
| 8 | 备份可用 | 打一份快照，`--list` 能看到，`integrity_check` 为 ok |
| 9 | 重启不丢数据 | `docker compose up -d --force-recreate` 后数据仍在 |

> 第 3 条要特别说明：**AI 没配 Key 不算故障**。后端设计成"服务照常起，只让 AI 接口 503"，前端会显示「未连接」而不是伪造结果（README 约定第 5 条）。所以自检里看的是"返回 503 且服务没崩"，不是"AI 必须能跑"。

---

## 5. 线上前端怎么切后端模式

前端构建时读两个 `VITE_*` 变量（`frontend/src/data/config.ts`）：

| 变量 | 作用 | 例 |
| --- | --- | --- |
| `VITE_DATA_MODE` | `backend` / `rest` / `api` → 走后端；其他值或留空 → 演示模式 | `backend` |
| `VITE_API_BASE` | 接口根地址，**不带末尾斜杠**；留空 = 同源 | `https://api.example.com` |

这两项是**构建期**注入的，不是运行时读的 —— 改完必须重新构建，刷新页面没用。

### 5.1 改 workflow

`.github/workflows/deploy.yml` 的 `Build` 步骤（当前是第 35–36 行）加上 `env`：

```yaml
      - name: Build
        env:
          VITE_DATA_MODE: backend
          VITE_API_BASE: https://api.example.com
        run: npm run build
```

> 现在**不要改**这个文件。等后端域名确认、`/api/health` 在公网 200 之后，再改、再推。

### 5.2 重新触发构建

```bash
# 改完 deploy.yml 推到 main，自动触发
git add .github/workflows/deploy.yml && git commit -m "ci: 前端切后端模式" && git push

# 或者手动触发一次（不产生新 commit 也能重跑）
gh workflow run "Deploy frontend to GitHub Pages"
gh run list --workflow="Deploy frontend to GitHub Pages" -L 3
```

### 5.3 验证真的切过去了

1. 打开 <https://nanamitouko0219.github.io/kaidan-creator/>
2. 页面顶部横幅应从「演示模式 · 数据只存在这台浏览器的 IndexedDB 里」变成「后端模式 · 接口 <你的 VITE_API_BASE>」（文案见 `frontend/src/components/ModeBanner.tsx:11` / `:22`）
3. DevTools → Network，能看到对 `https://api.example.com/api/stories` 的请求且返回 200
4. 建一条怪谈，刷新页面后还在（说明写进了 SQLite，不是 IndexedDB）

### 5.4 如果切完是白屏 / 请求全红

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 请求被 CORS 拦 | `CORS_ORIGINS` 没含 `https://nanamitouko0219.github.io` | 改 `.env` 后重启服务 |
| 混合内容被拦 | `VITE_API_BASE` 写成了 `http://` | 必须 `https://` |
| 请求 404 | `VITE_API_BASE` 带了末尾斜杠或少了协议 | 只写 `https://api.example.com` |
| 一直显示演示模式 | `VITE_DATA_MODE` 没注入或值写错 | 检查 workflow 的 `env`，重新构建 |
| 改了数据但页面还是旧的 | 浏览器 HTTP 缓存 | 已在 `frontend/src/data/restRepository.ts` 里对 REST 请求加 `cache: 'no-store'` |

---

## 6. 本机验证记录

分两块，别混着看：

- **6.A 已实测** —— 本轮在开发机（Windows + WSL2 Kali）上真跑过，命令和输出可以照着复现。
- **6.B 未实测，仅为推演** —— 没有可复查的证据。**不要当成已验证**，上线前自己跑一遍。

> 容器链路（镜像构建、容器启动、健康检查、数据卷持久化、容器内备份）全部在 6.B。
> 原因有两层：
>
> 1. 早先那轮试跑**没有成功走到终点**。`/var/lib/docker/buildkit/history.db` 里能看到一次 `kaidan-backend:local` 的构建尝试，
>    但 `dockerd2.log` 记录的失败原因是 `process "/bin/sh -c pip install --no-cache-dir -r requirements.txt" did not complete successfully: network bridge not found`
>    —— 当时 dockerd 是带 `--iptables=false --bridge=none` 起的，容器内没有网络。所以镜像根本没产出。
> 2. 现在也补不回来。`registry-1.docker.io` / `auth.docker.io` 不可达，PyPI 直连不可达（只有 `docker.1panel.live` 和 `pypi.tuna.tsinghua.edu.cn` 能连），
>    要重建得先改 dockerd 网络配置和 pip 源 —— 属于改系统配置，本轮按约定不做。
>
> 磁盘现状可以自查：`/var/lib/docker/image/overlay2/repositories.json` 里只有 `python:3.11-slim`，`containers/` 是空的，
> `volumes/` 下没有 `kaidan-data` 目录（`volumes/metadata.db` 里还留着一行 compose 标签，是删除后没清干净的残迹）。

### 6.A 已实测

#### 6.A.1 Compose 文件静态校验

本机 Windows 侧没有 Docker；WSL2 Kali 里是 Docker 客户端 28.5.2 + 独立 Compose v5.8.1（`/tmp/dc`），daemon 手动起（无 systemd）。

```
$ /tmp/dc -f docker-compose.yml config
name: backend
services:
  api:
    restart: unless-stopped
    container_name: kaidan-api
    environment:
      AI_SETTINGS_PATH: /data/ai_settings.json
      CORS_ORIGINS: http://localhost:5173,http://127.0.0.1:5173
      DATABASE_PATH: /data/kaidan.db
      DATABASE_URL: sqlite:////data/kaidan.db
      DEBUG: "false"
      HOST: 0.0.0.0
      LOG_LEVEL: info
      OPENAI_API_KEY: ""
      OPENAI_BASE_URL: https://api.openai.com/v1
      OPENAI_MODEL: gpt-4o-mini
      PORT: "8000"
    image: kaidan-backend:local
    logging:
      driver: json-file
      options:
        max-file: "3"
        max-size: 10m
    networks:
      default: null
    volumes:
      - type: volume
        source: kaidan-data
        target: /data
        volume: {}
    build:
      context: /mnt/d/Desktop/kaidan-creator/backend
      dockerfile: Dockerfile
    healthcheck:
      test:
        - CMD
        - python
        - -c
        - |
          import json, urllib.request, sys
          r = urllib.request.urlopen("http://127.0.0.1:8000/api/health", timeout=4)
          body = json.load(r)
          sys.exit(0 if r.status == 200 and body.get("database", {}).get("ok") else 1)
      timeout: 5s
      interval: 30s
      retries: 3
      start_period: 15s
    ports:
      - mode: ingress
        host_ip: 127.0.0.1
        target: 8000
        published: "8000"
        protocol: tcp
networks:
  default:
    name: backend_default
volumes:
  kaidan-data:
    name: kaidan-data
```

退出码 0。插值、健康检查、卷映射、端口绑定全部解析正确。

#### 6.A.2 CORS（裸机 uvicorn，不是容器）

这一条验的是应用层（FastAPI 中间件）配置，与跑在裸机还是容器无关。起法：`python main.py --port 8130`。

```
# 允许的源
$ curl -i -X OPTIONS http://127.0.0.1:8130/api/stories \
    -H 'Origin: http://localhost:5173' -H 'Access-Control-Request-Method: POST'
HTTP/1.1 200 OK
vary: Origin, Access-Control-Request-Method, Access-Control-Request-Headers, Access-Control-Request-Private-Network
access-control-allow-methods: DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT, QUERY
access-control-max-age: 600
access-control-allow-credentials: true
access-control-allow-origin: http://localhost:5173
content-length: 2

OK

# 未允许的源
$ curl -i -X OPTIONS http://127.0.0.1:8130/api/stories \
    -H 'Origin: https://evil.example' -H 'Access-Control-Request-Method: POST'
HTTP/1.1 400 Bad Request
（响应里没有 access-control-allow-origin，浏览器会拦住）
```

#### 6.A.3 AI 未配置 → 503，服务不崩（裸机）

```
$ OPENAI_API_KEY= python main.py --port 8131
INFO:     kaidan backend ready | db=D:\Desktop\kaidan-creator\backend\kaidan.db | cors=... | ai_key=not-configured

$ curl -sS -X POST http://127.0.0.1:8131/api/generate \
    -H 'Content-Type: application/json' -d '{"mode":"random"}' -w '\nHTTP %{http_code}\n'
{"code":"ai_not_configured","message":"还没有配置模型密钥。在 backend/.env 里填 OPENAI_API_KEY 后重启后端。","detail":null}
HTTP 503

$ curl -sS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:8131/api/health
HTTP 200
$ curl -sS -o /dev/null -w 'HTTP %{http_code}\n' http://127.0.0.1:8131/api/stories
HTTP 200
```

缺 Key 只让 AI 接口 503，业务接口和健康检查照常。

#### 6.A.4 启动日志不打印密钥（裸机）

塞一个假 Key 起服务，再看日志：

```
$ OPENAI_API_KEY=sk-FAKE-DO-NOT-LEAK-1234567890 python main.py --port 8130
INFO:     kaidan backend ready | db=... | cors=... | ai_key=configured

$ grep -c 'sk-' 启动日志
0
$ grep -c 'FAKE' 启动日志
0
```

日志只报 `configured` / `not-configured`（`backend/main.py` 的启动打印），Key 本身不落日志。

#### 6.A.5 nginx 配置校验

WSL 里 nginx 1.30.6（Windows 侧没装）。用自签证书把仓库里的配置原样 `include` 进一个临时 `http{}`，只替换证书路径：

```
$ nginx -t -c /tmp/nginxtest/nginx.conf
nginx: the configuration file /tmp/nginxtest/nginx.conf syntax is ok
nginx: configuration file /tmp/nginxtest/nginx.conf test is successful
```

只证明语法和指令合法，不证明真实证书、真实域名能跑通。

#### 6.A.6 备份 / 恢复（对库副本，离线）

拿 `backend/kaidan.db` 复制一份到 `tmp-verify/t.db` 再测，不碰真库、不用起服务。

```
$ python tools/backup_db.py --db ./tmp-verify/t.db --out-dir ./tmp-verify/bk --keep 5
源库：D:\Desktop\kaidan-creator\backend\tmp-verify\t.db
快照写入：D:\Desktop\kaidan-creator\backend\tmp-verify\bk\kaidan-20261205-005742.db
大小：135168 字节
integrity_check：ok
行数：generation_runs=0, map_positions=0, stories=0, story_elements=0, story_relations=0
保留最近 5 份，当前共 1 份

# 快照之后往库里写一行，模拟「快照之后发生的事情」
插入后 stories = 1

# 恢复
$ python tools/backup_db.py --db ./tmp-verify/t.db --out-dir ./tmp-verify/bk \
    --restore ./tmp-verify/bk/kaidan-20261205-005742.db
当前库已另存：D:\Desktop\kaidan-creator\backend\tmp-verify\t-before-restore-20261205-005747.db
恢复前行数：generation_runs=0, map_positions=0, stories=1, story_elements=0, story_relations=0
已用快照覆盖：D:\Desktop\kaidan-creator\backend\tmp-verify\t.db
恢复后 integrity_check：ok
恢复后行数：generation_runs=0, map_positions=0, stories=0, story_elements=0, story_relations=0
行数与快照一致 ✓

$ 恢复后核对
stories = 0
```

| 表 | 快照时 | 改动后 | 恢复后 | 结论 |
| --- | --- | --- | --- | --- |
| `stories` | 0 | 1 | 0 | 回到快照状态 |
| `story_elements` | 0 | 0 | 0 | 一致 |
| `story_relations` | 0 | 0 | 0 | 一致 |
| `map_positions` | 0 | 0 | 0 | 一致 |
| `generation_runs` | 0 | 0 | 0 | 一致 |

覆盖前会把当前库另存成 `<stem>-before-restore-<时间戳>.db`，所以恢复本身是可回退的。

#### 6.A.7 保留 N 份

```
$ for i in 1 2 3; do python tools/backup_db.py --db ./tmp-verify/t.db --out-dir ./tmp-verify/bk --keep 2; done
保留最近 2 份，当前共 2 份
清理旧快照：kaidan-20261205-005742.db
保留最近 2 份，当前共 2 份
清理旧快照：kaidan-20261205-005753.db
保留最近 2 份，当前共 2 份

$ python tools/backup_db.py --db ./tmp-verify/t.db --out-dir ./tmp-verify/bk --list
D:\Desktop\kaidan-creator\backend\tmp-verify\bk 下的快照（新 → 旧）：
  kaidan-20261205-005756.db     132.0 KB  2026-12-05 00:57:56
  kaidan-20261205-005755.db     132.0 KB  2026-12-05 00:57:55
```

#### 6.A.8 为什么不能直接 `cp kaidan.db`

WAL 模式下只拷主文件会丢表。实测（`tmp-wal/`）：

```
源库行数: 2
旁文件: [('src.db', 4096), ('src.db-shm', 32768), ('src.db-wal', 20632)]
cp 副本报错: OperationalError no such table: stories
backup 副本行数: 2
backup integrity: ok
```

注意 `cp` 副本报的不是「损坏」，而是 **`no such table: stories`** —— 表结构还在 WAL 里没合并进主文件，直接读就是个空库。这种失败最容易被误判成「备份成功了」。

### 6.B 未实测（仅为推演）

下面这些**没有可复查的证据**，上线前请在目标机器上自己跑一遍再打勾：

| 项 | 状态 | 说明 |
| --- | --- | --- |
| 镜像能构建成功 | 未验证 | 唯一一次尝试在 `pip install` 处失败（`network bridge not found`），未产出镜像 |
| 容器能起来并 healthy | 未验证 | 依赖上一条 |
| 数据卷重建容器后数据还在 | 未验证 | 依赖上一条 |
| `AI_SETTINGS_PATH` 指向卷后设置不丢 | 未验证 | 依赖上一条 |
| 容器内跑 `tools/backup_db.py` 能落盘 | 未验证 | 依赖上一条 |
| 容器日志不含密钥 | 未验证 | 应用层已在 6.A.4 裸机验证，容器层未复核 |

早先那轮试跑只走到 `pip install` 就因容器内无网络失败了（见本节开头的日志原文），镜像从未产出；构建缓存里的记录和 `volumes/metadata.db` 的残留标签都不构成「跑通」的证据，所以容器链路整体按未验证对待。

验证方法：在能联网的机器上 `cd backend && docker compose up -d --build`，然后照第 4 节的清单逐项打。

---

## 7. 已知限制

| 项 | 状态 | 说明 |
| --- | --- | --- |
| 多 worker | 未支持 | SQLite 写入串行，`uvicorn --workers > 1` 会锁等待；要扩容得换 Postgres |
| 请求限流 | 未做 | 公网暴露前在 nginx 加 `limit_req`，或换 Cloudflare |
| 认证 | 未做 | 接口目前全开放，谁拿到域名都能读写；上线前至少加一道 Basic Auth 或 IP 白名单 |
| 数据库自动迁移 | 未做 | 见第 0 节 |
| 备份异地 | 未做 | 脚本只落本地目录，异地同步要自己配 |
| 真实域名/证书 | 未跑 | 开发机没有域名，certbot 那几行是标准流程，未在本机验证 |

> **「认证未做」是上线前最该先解决的一条。** 现在的接口没有任何鉴权，一个公开域名等于把数据库的读写权限摊开。
> 最小可行做法：nginx 上加 `auth_basic`，或者在前面套 Cloudflare Access。
