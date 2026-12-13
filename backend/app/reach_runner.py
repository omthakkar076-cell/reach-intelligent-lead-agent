"""Safe, allowlisted subprocess wrapper around the installed Agent Reach CLI."""

from __future__ import annotations

import asyncio
import json
import re
import sys
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

from .config import build_subprocess_env, resolve_agent_reach_bin

ALLOWED_CHANNELS: dict[str, dict[str, Any]] = {
    "web": {"label": "Web", "actions": {"search", "read"}},
    "github": {"label": "GitHub", "actions": {"search", "read"}},
    "youtube": {"label": "YouTube", "actions": {"search", "read", "subtitle"}},
    "v2ex": {"label": "V2EX", "actions": {"hot", "node", "read", "user"}},
    "reddit": {"label": "Reddit", "actions": {"search", "read", "subreddit"}},
    "instagram": {"label": "Instagram", "actions": {"search", "profile", "posts"}},
    "linkedin": {"label": "LinkedIn", "actions": {"jobs", "read"}},
    "bilibili": {"label": "Bilibili", "actions": {"search", "read", "hot", "subtitle"}},
}

ALLOWED_BACKENDS = {"public-web", "exa", "jina", "github-api", "yt-dlp", "v2ex-api", "opencli", "bili-cli"}

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")
_HANDLE_RE = re.compile(r"^[A-Za-z0-9._-]{1,80}$")


@dataclass
class ReachCommandResult:
    ok: bool
    exit_code: int
    data: dict[str, Any] | None
    stdout: str
    stderr: str
    error_code: str | None = None
    error_message: str | None = None
    error_hint: str | None = None


def _sanitize_text(value: str, *, max_len: int = 400) -> str:
    cleaned = _CONTROL_CHARS_RE.sub(" ", value).strip()
    if not cleaned:
        raise ValueError("Input cannot be empty.")
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len]
    return cleaned


def _validate_url(url: str) -> str:
    cleaned = _sanitize_text(url, max_len=2048)
    parsed = urlsplit(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL must be a valid http:// or https:// address.")
    return cleaned


def _validate_handle(value: str, label: str = "identifier") -> str:
    cleaned = _sanitize_text(value, max_len=80).lstrip("@")
    if not _HANDLE_RE.fullmatch(cleaned):
        raise ValueError(f"Invalid {label}: only letters, numbers, '.', '_' and '-' are allowed.")
    return cleaned


def _bounded_limit(limit: int, *, low: int = 1, high: int = 20) -> int:
    return max(low, min(high, int(limit)))


def _win_creation_flags() -> int:
    if sys.platform == "win32":
        return 0x08000000  # CREATE_NO_WINDOW
    return 0


def _extract_json(stdout: str) -> dict[str, Any] | None:
    text = stdout.strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        for line in reversed(text.splitlines()):
            line = line.strip()
            if line.startswith("{") and line.endswith("}"):
                try:
                    parsed = json.loads(line)
                    if isinstance(parsed, dict):
                        return parsed
                except json.JSONDecodeError:
                    continue
    return None


async def run_agent_reach(args: list[str], *, timeout: float = 60.0) -> ReachCommandResult:
    """Execute an allowlisted Agent Reach command safely without a shell."""
    exe = resolve_agent_reach_bin()
    if not exe:
        return ReachCommandResult(
            ok=False,
            exit_code=-1,
            data=None,
            stdout="",
            stderr="",
            error_code="NOT_INSTALLED",
            error_message="agent-reach executable could not be found on PATH or in ~/.local/bin.",
            error_hint="Ensure Agent Reach v1.6.2 is installed via uv.",
        )

    validate_args(args)

    try:
        proc = await asyncio.create_subprocess_exec(
            exe,
            *args,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=build_subprocess_env(),
            creationflags=_win_creation_flags(),
        )
    except OSError as exc:
        return ReachCommandResult(
            ok=False,
            exit_code=-1,
            data=None,
            stdout="",
            stderr=str(exc),
            error_code="EXEC_ERROR",
            error_message=f"Failed to start agent-reach: {exc}",
        )

    try:
        stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except asyncio.TimeoutError:
        try:
            proc.kill()
        except ProcessLookupError:
            pass
        await proc.wait()
        return ReachCommandResult(
            ok=False,
            exit_code=-1,
            data=None,
            stdout="",
            stderr="",
            error_code="TIMEOUT",
            error_message=f"agent-reach command timed out after {int(timeout)}s.",
            error_hint="Try narrowing your query or reducing the number of channels.",
        )

    stdout = stdout_b.decode("utf-8", errors="replace").strip()
    stderr = stderr_b.decode("utf-8", errors="replace").strip()
    data = _extract_json(stdout)
    rc = proc.returncode if proc.returncode is not None else -1

    if data is not None:
        ok = bool(data.get("ok", rc == 0))
        err = data.get("error") or {}
        if isinstance(err, dict):
            err_code = err.get("code")
            err_msg = err.get("message")
            err_hint = err.get("hint")
        else:
            err_code = None
            err_msg = str(err) if err else None
            err_hint = None
        return ReachCommandResult(
            ok=ok,
            exit_code=rc,
            data=data,
            stdout=stdout,
            stderr=stderr,
            error_code=err_code,
            error_message=err_msg,
            error_hint=err_hint,
        )

    return ReachCommandResult(
        ok=(rc == 0),
        exit_code=rc,
        data=None,
        stdout=stdout,
        stderr=stderr,
        error_code="CLI_ERROR" if rc != 0 else None,
        error_message=stderr or stdout or (f"Exited with code {rc}" if rc != 0 else None),
    )


def validate_args(args: list[str]) -> None:
    """Strictly allowlist Agent Reach subcommands and arguments."""
    if not args:
        raise ValueError("Empty command.")
    head = args[0]

    if head in ("version", "doctor", "channels"):
        if len(args) != 1:
            raise ValueError(f"Unexpected arguments for {head}.")
        return

    if head == "browser":
        if args != ["browser", "status"]:
            raise ValueError("Only 'browser status' is allowed.")
        return

    if head == "check":
        if len(args) != 2 or args[1] not in ALLOWED_CHANNELS:
            raise ValueError("Invalid channel for 'check'.")
        return

    if head == "read":
        if len(args) not in (2, 4):
            raise ValueError("Invalid 'read' arguments.")
        _validate_url(args[1])
        if len(args) == 4:
            if args[2] != "--backend" or args[3] not in ALLOWED_BACKENDS:
                raise ValueError("Invalid backend for 'read'.")
        return

    if head not in ALLOWED_CHANNELS:
        raise ValueError(f"Channel '{head}' is not in allowlist.")
    if len(args) < 2 or args[1] not in ALLOWED_CHANNELS[head]["actions"]:
        raise ValueError(f"Action '{args[1] if len(args) > 1 else ''}' is not allowed for '{head}'.")

    # Validate optional flags strictly
    i = 2
    while i < len(args):
        token = args[i]
        if token in ("--limit", "--lang", "--location", "--backend", "--timeout"):
            if i + 1 >= len(args):
                raise ValueError(f"Missing value for {token}.")
            val = args[i + 1]
            if token == "--limit":
                int(val)
            elif token == "--timeout":
                float(val)
            elif token == "--backend" and val not in ALLOWED_BACKENDS:
                raise ValueError(f"Disallowed backend: {val}")
            else:
                if _CONTROL_CHARS_RE.search(val):
                    raise ValueError("Control characters are not allowed in arguments.")
                _sanitize_text(val, max_len=120)
            i += 2
        else:
            if _CONTROL_CHARS_RE.search(token):
                raise ValueError("Control characters are not allowed in arguments.")
            _sanitize_text(token, max_len=2048)
            i += 1


def build_channel_command(
    channel: str,
    action: str,
    *,
    query: str | None = None,
    target: str | None = None,
    limit: int = 5,
    backend: str | None = None,
    location: str | None = None,
    lang: str | None = None,
    timeout: int = 45,
) -> list[str]:
    """Build a safe, validated argument list for a channel action."""
    if channel not in ALLOWED_CHANNELS:
        raise ValueError(f"Unsupported channel: {channel}")
    if action not in ALLOWED_CHANNELS[channel]["actions"]:
        raise ValueError(f"Unsupported action '{action}' for channel '{channel}'")

    args: list[str] = [channel, action]

    if action == "search" or (channel == "linkedin" and action == "jobs"):
        args.append(_sanitize_text(query or "", max_len=300))
        if location and channel == "linkedin":
            args.extend(["--location", _sanitize_text(location, max_len=100)])
        args.extend(["--limit", str(_bounded_limit(limit, high=15))])
    elif action == "read":
        t = _sanitize_text(target or "", max_len=2048)
        if t.startswith(("http://", "https://")):
            t = _validate_url(t)
        args.append(t)
    elif action == "subtitle":
        args.append(_sanitize_text(target or "", max_len=500))
        if lang:
            args.extend(["--lang", _sanitize_text(lang, max_len=80)])
    elif action in ("profile", "posts", "user"):
        args.append(_validate_handle(target or "", "username"))
        if action == "posts":
            args.extend(["--limit", str(_bounded_limit(limit, high=12))])
    elif action == "node":
        args.append(_validate_handle((target or "").lstrip("/"), "node"))
        args.extend(["--limit", str(_bounded_limit(limit, high=15))])
    elif action == "subreddit":
        sub = (target or "").removeprefix("r/").strip()
        args.append(_validate_handle(sub, "subreddit"))
        args.extend(["--limit", str(_bounded_limit(limit, high=15))])
    elif action == "hot":
        args.extend(["--limit", str(_bounded_limit(limit, high=15))])

    if backend:
        if backend not in ALLOWED_BACKENDS:
            raise ValueError(f"Invalid backend: {backend}")
        args.extend(["--backend", backend])

    if timeout:
        args.extend(["--timeout", str(max(10, min(120, int(timeout))))])

    validate_args(args)
    return args
