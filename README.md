# Kaidan Creator

Import, parse, and recombine Japanese-style horror stories (*kaidan*), generate new ones with an LLM, and watch how they relate on a black-and-white exploration map.

Inspired by the "kaidan creator" from *Otherside Picnic*, volume 10.

**Live demo:** <https://nanamitouko0219.github.io/kaidan-creator/>

The demo runs entirely in the browser — data lives in IndexedDB, no account, no server. Open the archive, load the seven sample threads, then look at the map and the relation graph.

![Exploration map](docs/screenshots/m3-map-first.png)

## What it does

- **Archive** — import `.txt` / `.md`, or write a story by hand. Search, filter by source, per-story detail pages.
- **AI analysis** — extract summary, tags, and entities (people, places, objects, rules, motifs) into structured JSON, with schema validation and retry. The original text is never overwritten.
- **AI generation** — four modes: derive from one story, fuse several, generate a random new one, or generate from specified entities. Streamed over SSE, stoppable mid-run.
- **Exploration map** — deterministic layout, Marching Squares contours, three density bands. Positions are persisted, so a reload reproduces the exact same image.
- **Relation graph** — force layout with collision relaxation; drag, zoom, click a node for adjacency highlighting, click an edge for the relation description.
- **Data management** — versioned JSON export, validated import with overwrite/skip, two-step clear.
- **Access token** — optional `Authorization: Bearer` support, stored in `sessionStorage` only.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind 4, Zustand 5, React95 v10, `@xyflow/react` 13, Canvas 2D |
| Backend | FastAPI, Pydantic, SQLAlchemy, SQLite, OpenAI SDK |
| Hosting | GitHub Pages (static, demo mode) + optional self-hosted API |

The interface is a dark archival terminal built on React95. Style layer order, component boundaries, and numbering rules are documented in [docs/UI_ARCHITECTURE.md](docs/UI_ARCHITECTURE.md) — read that before touching the UI.

## Quick start

Frontend only (demo mode, no backend needed):

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173/kaidan-creator/
```

Windows users can run `scripts\dev.bat`, which creates the virtualenv, installs dependencies, and starts both processes.

Full stack:

```bash
# terminal 1 — backend
cd backend
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
cp .env.example .env
.venv/Scripts/python.exe -m uvicorn main:app --reload --port 8000

# terminal 2 — frontend, pointing at the API
cd frontend
printf 'VITE_DATA_MODE=backend\nVITE_API_BASE=http://127.0.0.1:8000\n' > .env.local
npm run dev
```

Health check: <http://127.0.0.1:8000/api/health> · API docs: <http://127.0.0.1:8000/api/docs>

## Data modes

Pages depend only on the `StoryRepository` interface in `frontend/src/data/types.ts`. Switching implementations is an environment variable, not a code change:

```bash
# frontend/.env.local
VITE_DATA_MODE=demo      # IndexedDB, local only, works on GitHub Pages
VITE_API_BASE=           # empty = same origin (dev server proxies /api)

# or
VITE_DATA_MODE=backend
VITE_API_BASE=http://127.0.0.1:8000
```

Demo mode is labeled in the header, the archive, and the detail page.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check, includes database |
| GET | `/api/stories?query=&source_type=` | List, search, filter |
| POST | `/api/stories` | Create |
| GET | `/api/stories/{id}` | Read one |
| PATCH | `/api/stories/{id}` | Update |
| DELETE | `/api/stories/{id}` | Delete, cascades to elements and relations |
| GET | `/api/stories/{id}/elements` | Elements of one story |
| POST | `/api/elements` | Create element |
| DELETE | `/api/elements/{id}` | Delete element |
| GET | `/api/relations?story_id=` | Relations |
| POST | `/api/relations` | Create relation |
| DELETE | `/api/relations/{id}` | Delete relation |
| GET / PUT / DELETE | `/api/map-positions` | Persisted map coordinates |
| GET | `/api/settings/ai` | Model settings plus `configured` and `key_source` (never the key) |
| PATCH | `/api/settings/ai` | Update base URL, model, temperature, max tokens, timeout |
| POST | `/api/settings/test-connection` | Minimal request to verify connectivity |
| POST | `/api/stories/{id}/analyze` | Structured analysis |
| POST | `/api/generate` | Four generation modes, `text/event-stream` |
| GET | `/api/generate/{run_id}` | Run status and partial output |
| POST | `/api/generate/{run_id}/save` | Save the draft as a story |

Errors share one shape: `{code, message, detail}`.

When `API_TOKEN` is set on the backend, every `/api/*` request except `/api/health` requires `Authorization: Bearer <token>`. Leave it empty to disable auth.

## Using a real model

The key is read only from `backend/.env`; the frontend never touches it.

```bash
cd backend
cp .env.example .env
# OPENAI_API_KEY=...
# OPENAI_BASE_URL=https://api.openai.com/v1
# OPENAI_MODEL=gpt-4o-mini
```

Without a key the backend still runs. AI endpoints return `503 ai_not_configured` and the UI shows "no key configured" instead of pretending.

To exercise the AI paths without a key, `backend/tools/mock_openai.py` implements the OpenAI protocol locally and deliberately returns malformed JSON on the first attempt, so the retry path gets tested:

```bash
.venv/Scripts/python.exe tools/mock_openai.py 8765
OPENAI_API_KEY=test-key .venv/Scripts/python.exe -m uvicorn main:app --port 8001
```

## Verification

Every stage has a written acceptance record with commands and output:

- Frontend routes, console errors, screenshots, map determinism — `tools/ui-accept/check.mjs`

```bash
node tools/ui-accept/check.mjs --base http://127.0.0.1:5173/kaidan-creator \
  --routes /,/archive,/create,/map,/graph,/data,/settings
```

- Stage records live in `docs/STAGE_*_VERIFY.md`
- Backend deployment guide: [docs/DEPLOY_BACKEND.md](docs/DEPLOY_BACKEND.md)

## Conventions

1. The original text is stored in its own field and is never overwritten by AI output.
2. AI-generated content is always marked (`aiGenerated`, `origin='ai'`, relation `status='ai-suggested'`).
3. API keys live only in the backend environment — never in the frontend, `localStorage`, the repository, or logs.
4. GitHub Pages hosts static files only, so the frontend ships a standalone demo mode that is clearly labeled.
5. When the backend is unavailable, AI features say so rather than fabricating results.
6. Generated text lands in `generation_runs` as a draft; it enters the archive only after the user saves it.
7. Map coordinates and layout are deterministic: same data and viewport must produce byte-identical screenshots across reloads.

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`, which builds the frontend and publishes it to GitHub Pages. Set Pages → Source to **GitHub Actions** once. The `base` in `frontend/vite.config.ts` is `/kaidan-creator/` and must match the repository name.

The API is deployed separately — Docker Compose or systemd + nginx, both covered in [docs/DEPLOY_BACKEND.md](docs/DEPLOY_BACKEND.md), including database backup (`backend/tools/backup_db.py`, an online snapshot — do not copy `kaidan.db` while the service runs), CORS, and how to point the frontend at it.

## Sample content

The seven threads bundled with the app are Japanese internet ghost stories (2ch occult board and *sharakowai* threads), archived with their original floor numbers and dates. They are other people's work: fine for personal use, but check redistribution terms before publishing them yourself. Details are in the header of `frontend/src/data/sampleArchive.ts`.

## License

No license file yet, so all rights are reserved by default. React95 is MIT; its bundled Windows icon set is not covered by that license and is deliberately excluded from this project's imports.
