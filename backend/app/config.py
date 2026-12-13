"""Application configuration and dynamic Agent Reach executable resolution."""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "reach_intelligence.db"
FRONTEND_DIST_DIR = PROJECT_ROOT / "frontend" / "dist"

APP_HOST = os.environ.get("REACH_APP_HOST", "127.0.0.1")
APP_PORT = int(os.environ.get("REACH_APP_PORT", "8787"))


def build_subprocess_env() -> dict[str, str]:
    """Build a safe UTF-8 subprocess environment with refreshed Windows User/Machine PATH."""
    env = dict(os.environ)
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"

    extra_paths: list[str] = []
    local_bin = Path.home() / ".local" / "bin"
    if local_bin.is_dir():
        extra_paths.append(str(local_bin))

    if sys.platform == "win32":
        try:
            import winreg

            for root, subkey in (
                (winreg.HKEY_CURRENT_USER, r"Environment"),
                (
                    winreg.HKEY_LOCAL_MACHINE,
                    r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment",
                ),
            ):
                with winreg.OpenKey(root, subkey) as key:
                    val, _ = winreg.QueryValueEx(key, "Path")
                    if val:
                        extra_paths.extend(
                            os.path.expandvars(p) for p in val.split(";") if p.strip()
                        )
        except OSError:
            pass

    existing = [p for p in env.get("PATH", "").split(os.pathsep) if p.strip()]
    merged: list[str] = []
    seen: set[str] = set()
    for p in extra_paths + existing:
        norm = os.path.normcase(os.path.normpath(p))
        if norm not in seen:
            seen.add(norm)
            merged.append(p)
    env["PATH"] = os.pathsep.join(merged)
    return env


def resolve_agent_reach_bin() -> str | None:
    """Dynamically locate the agent-reach executable on Windows or POSIX."""
    override = os.environ.get("AGENT_REACH_BIN", "").strip()
    if override and Path(override).is_file():
        return str(Path(override).resolve())

    env = build_subprocess_env()
    found = shutil.which("agent-reach", path=env.get("PATH"))
    if found:
        return str(Path(found).resolve())

    candidates = [
        Path.home() / ".local" / "bin" / "agent-reach.exe",
        Path.home() / ".local" / "bin" / "agent-reach",
        Path.home() / ".cargo" / "bin" / "agent-reach.exe",
    ]
    for cand in candidates:
        if cand.is_file():
            return str(cand.resolve())
    return None
