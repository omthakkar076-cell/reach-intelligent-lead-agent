# Reach Intelligence

**Research Anything. Discover Everything.**

Reach Intelligence is a local-first AI internet research workspace powered by your installed **Agent Reach v1.6.2** CLI, React + TypeScript + Tailwind CSS on the frontend, and FastAPI + SQLite on the backend.

## Architecture & Security

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide icons (`frontend/`).
- **Backend:** Python 3.12, FastAPI, Uvicorn, SQLite (`backend/`), bound strictly to `127.0.0.1:8787` by default.
- **Agent Reach Integration (`backend/app/reach_runner.py`):**
  - Dynamically locates `agent-reach.exe` on Windows (`PATH` + `%USERPROFILE%\.local\bin`).
  - Invokes `asyncio.create_subprocess_exec` with argument lists (`shell=False`, `CREATE_NO_WINDOW`) and strict command/channel/URL allowlisting.
  - Never accesses personal Chrome profiles, cookies, passwords, or runs destructive management commands.
- **Real-time Progress:** Server-Sent Events (`/api/research/{task_id}/events`) stream live execution steps from the backend to the UI.
- **Grounded AI Synthesis (`backend/app/ai_provider.py`):** Supports Google Gemini or any OpenAI-compatible provider configured in **Settings** (or via `.env`), plus a deterministic local evidence synthesizer when no API key is configured.

## Quick Start (Windows)

1. Ensure **Agent Reach v1.6.2** is installed (`agent-reach version`).
2. Double-click **`start.bat`** (or run `.\start.bat` in PowerShell).
   - Starts FastAPI on `http://127.0.0.1:8787` serving the compiled React UI and opens your browser.
3. To stop the server cleanly, double-click **`stop.bat`**.

For hot-reload development, use **`start-dev.bat`** (runs FastAPI on `:8787` and Vite on `:5173`).

## Manual Setup (If Installing on Another Windows PC)

```powershell
# Backend
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt

# Frontend
cd ..\frontend
npm install
npm run build
```

Copy `.env.example` to `.env` if you want to customize host/port or set `GEMINI_API_KEY` via environment variables (or configure your Gemini API key directly in the **Settings** tab).

## Running Automated Live Tests

```powershell
cd backend
.venv\Scripts\python.exe -m pytest tests -v
```

This tests allowlist security validation, live `agent-reach doctor` diagnostics, real Web, YouTube, and GitHub queries, SQLite persistence, and Markdown/JSON/PDF report exports.
