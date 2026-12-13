"""Report export helpers for Markdown, JSON, and PDF."""

from __future__ import annotations

import json
from io import BytesIO
from pathlib import Path
from typing import Any

from fpdf import FPDF


def _load_unicode_font(pdf: FPDF) -> str:
    """Register a Windows TTF Unicode font if available, else fall back to Helvetica."""
    candidates = [
        Path(r"C:\Windows\Fonts\arial.ttf"),
        Path(r"C:\Windows\Fonts\segoeui.ttf"),
        Path(r"C:\Windows\Fonts\calibri.ttf"),
    ]
    for font_path in candidates:
        if font_path.is_file():
            try:
                pdf.add_font("AppFont", "", str(font_path))
                bold_path = font_path.with_name(font_path.stem + "bd.ttf")
                if bold_path.is_file():
                    pdf.add_font("AppFont", "B", str(bold_path))
                else:
                    pdf.add_font("AppFont", "B", str(font_path))
                return "AppFont"
            except Exception:
                continue
    return "Helvetica"


def _safe_text(text: str, font_name: str) -> str:
    if font_name != "Helvetica":
        return text.replace("\x00", "")
    return text.encode("latin-1", "replace").decode("latin-1")


def export_markdown(report: dict[str, Any], items: list[dict[str, Any]], channel_runs: list[dict[str, Any]]) -> str:
    lines: list[str] = [
        f"# {report['title']}",
        "",
        f"- **Query:** {report['query']}",
        f"- **Mode:** {report['mode']}",
        f"- **Generated At:** {report['created_at']}",
        f"- **Synthesis Engine:** {report.get('ai_provider') or 'N/A'}",
        "",
        "## Executive Summary",
        report.get("summary") or "",
        "",
        "## Key Findings",
    ]
    for finding in report.get("key_findings") or []:
        lines.append(f"- {finding}")
    if not report.get("key_findings"):
        lines.append("- No structured findings extracted.")

    lines.extend(["", "## Insights & Opportunities"])
    for ins in report.get("insights") or []:
        if isinstance(ins, dict):
            lines.append(f"- **{ins.get('title', 'Insight')}** ({ins.get('kind', 'insight')}): {ins.get('detail', '')}")
        else:
            lines.append(f"- {ins}")
    if not report.get("insights"):
        lines.append("- None generated.")

    if report.get("ai_synthesis"):
        lines.extend(["", "## Synthesis", report["ai_synthesis"]])

    lines.extend(["", "## Channel Execution & Limitations"])
    for run in channel_runs:
        line = f"- **{run['channel']} ({run['action']})**: {run['status']} — {run.get('item_count', 0)} item(s)"
        if run.get("error_message"):
            line += f" | Error: {run['error_message']}"
        lines.append(line)
    for lim in report.get("limitations") or []:
        lines.append(f"- Limitation: {lim}")

    lines.extend(["", "## Retrieved Sources"])
    for idx, it in enumerate(items, 1):
        lines.append(f"### {idx}. {it.get('title') or 'Untitled'} ({it['channel']}/{it['action']})")
        if it.get("url"):
            lines.append(f"- URL: {it['url']}")
        if it.get("author"):
            lines.append(f"- Author: {it['author']}")
        if it.get("published_at"):
            lines.append(f"- Published: {it['published_at']}")
        if it.get("text"):
            lines.append("")
            lines.append(it["text"][:1500])
        lines.append("")

    return "\n".join(lines)


def export_json(report: dict[str, Any], items: list[dict[str, Any]], channel_runs: list[dict[str, Any]]) -> str:
    payload = {
        "report": report,
        "channel_runs": channel_runs,
        "items": items,
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def export_pdf(report: dict[str, Any], items: list[dict[str, Any]], channel_runs: list[dict[str, Any]]) -> bytes:
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    font = _load_unicode_font(pdf)

    def heading(txt: str, size: int = 14) -> None:
        pdf.ln(3)
        pdf.set_x(pdf.l_margin)
        pdf.set_font(font, "B", size)
        pdf.multi_cell(pdf.epw, 7, _safe_text(txt, font), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1)

    def body(txt: str, size: int = 10) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.set_font(font, "", size)
        # Break ultra-long unbroken tokens (like long URLs) safely
        words = []
        for tok in txt.split(" "):
            if len(tok) > 75:
                words.extend(tok[i : i + 75] for i in range(0, len(tok), 75))
            else:
                words.append(tok)
        pdf.multi_cell(pdf.epw, 5.5, _safe_text(" ".join(words), font), new_x="LMARGIN", new_y="NEXT")

    heading(report.get("title") or "Reach Intelligence Report", size=16)
    body(
        f"Query: {report.get('query', '')}\n"
        f"Mode: {report.get('mode', '')} | Generated: {report.get('created_at', '')}\n"
        f"Synthesis Engine: {report.get('ai_provider') or 'N/A'}"
    )

    heading("Executive Summary")
    body(report.get("summary") or "N/A")

    heading("Key Findings")
    findings = report.get("key_findings") or []
    if findings:
        for f in findings:
            body(f"- {f}")
    else:
        body("- None extracted.")

    if report.get("insights"):
        heading("Insights & Opportunities")
        for ins in report["insights"]:
            if isinstance(ins, dict):
                body(f"- {ins.get('title', 'Insight')}: {ins.get('detail', '')}")
            else:
                body(f"- {ins}")

    heading("Channel Status & Limitations")
    for run in channel_runs:
        msg = f"- {run['channel']} ({run['action']}): {run['status']}, {run.get('item_count', 0)} item(s)"
        if run.get("error_message"):
            msg += f" | {run['error_message']}"
        body(msg)
    for lim in report.get("limitations") or []:
        body(f"- Limitation: {lim}")

    heading("Retrieved Sources")
    for idx, it in enumerate(items[:25], 1):
        body(
            f"[{idx}] {it.get('title') or 'Untitled'} ({it['channel']}/{it['action']})\n"
            f"URL: {it.get('url') or 'N/A'}\n"
            f"{(it.get('text') or '')[:500]}"
        )
        pdf.ln(2)

    buf = BytesIO()
    pdf.output(buf)
    return buf.getvalue()
