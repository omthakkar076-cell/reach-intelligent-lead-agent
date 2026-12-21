"""Backend HTML5/CSS3 Art Direction & Motion Graphics Renderer (15-Year Agency Standard)."""

from __future__ import annotations

import html
import re
from typing import Any


def _safe_hex(val: Any, fallback: str) -> str:
    s = str(val or "").strip()
    return s if re.fullmatch(r"#[0-9A-Fa-f]{6}", s) else fallback


def _esc(val: Any) -> str:
    return html.escape(str(val or ""), quote=True)


def _theme_tokens(theme: str, primary_hex: str, accent_hex: str) -> dict[str, str]:
    t = (theme or "dark_editorial").lower()
    p = _safe_hex(primary_hex, "#09090b")
    a = _safe_hex(accent_hex, "#6366f1")
    if t == "warm_editorial":
        return {
            "bg": "#faf6ef",
            "bg2": "#efe7da",
            "surface": "rgba(255,255,255,0.82)",
            "text": "#18181b",
            "muted": "#52525b",
            "accent": "#c2410c",
            "accentSoft": "rgba(194,65,12,0.12)",
            "border": "rgba(24,24,27,0.12)",
            "grid": "rgba(24,24,27,0.05)",
            "badgeText": "#9a3412",
        }
    if t == "emerald_terminal":
        return {
            "bg": "#03120e",
            "bg2": "#072019",
            "surface": "rgba(6,78,59,0.22)",
            "text": "#ecfdf5",
            "muted": "#a7f3d0",
            "accent": "#10b981",
            "accentSoft": "rgba(16,185,129,0.16)",
            "border": "rgba(16,185,129,0.28)",
            "grid": "rgba(16,185,129,0.07)",
            "badgeText": "#6ee7b7",
        }
    if t == "indigo_obsidian":
        return {
            "bg": "#0b0d1f",
            "bg2": "#131735",
            "surface": "rgba(255,255,255,0.05)",
            "text": "#f8fafc",
            "muted": "#cbd5e1",
            "accent": a,
            "accentSoft": "rgba(99,102,241,0.18)",
            "border": "rgba(129,140,248,0.25)",
            "grid": "rgba(255,255,255,0.05)",
            "badgeText": "#c7d2fe",
        }
    # dark_editorial (Noir Swiss)
    return {
        "bg": "#070709" if p == "#0f172a" else p,
        "bg2": "#111116",
        "surface": "rgba(255,255,255,0.045)",
        "text": "#fafafa",
        "muted": "#a1a1aa",
        "accent": a,
        "accentSoft": "rgba(99,102,241,0.16)",
        "border": "rgba(255,255,255,0.11)",
        "grid": "rgba(255,255,255,0.045)",
        "badgeText": "#e0e7ff",
    }


def _logo_badge_html(goals: dict[str, Any], cls: str = "crest-badge", size_px: int = 28) -> str:
    logo = str(goals.get("brand_logo_url") or "").strip()
    brand_ch = _esc((goals.get("brand_name") or "B")[:1].upper())
    if logo and (logo.startswith("http") or logo.startswith("/") or logo.startswith("data:image/")):
        return f'<img src="{_esc(logo)}" alt="" style="width:{size_px}px;height:{size_px}px;border-radius:8px;object-fit:contain;background:rgba(255,255,255,0.08);padding:2px;flex-shrink:0;" />'
    return f'<span class="{cls}">{brand_ch}</span>'


def render_carousel_deck_html(
    creative: dict[str, Any],
    production_kit: dict[str, Any],
    goals: dict[str, Any],
    theme: str | None = None,
) -> str:
    """Render an interactive multi-slide 4:5 (1080x1350 aspect) art-directed HTML5/CSS3 carousel deck."""
    slides = list(production_kit.get("carousel_slides") or [])
    chosen_theme = theme or production_kit.get("design_theme") or "dark_editorial"
    tok = _theme_tokens(chosen_theme, goals.get("brand_primary_hex"), goals.get("brand_accent_hex"))
    brand = _esc(goals.get("brand_name") or "Brand")
    platform = _esc(str(creative.get("platform") or "LINKEDIN").upper())
    niche = _esc(goals.get("niche") or "Growth")
    handle = _esc(re.sub(r"[^a-z0-9_]", "", (goals.get("brand_name") or "brand").lower()) or "brand")
    total = max(1, len(slides))

    cards_html: list[str] = []
    for idx, sl in enumerate(slides):
        role = str(sl.get("role") or ("cover" if idx == 0 else "insight")).lower()
        kicker = _esc(sl.get("kicker") or f"0{idx + 1} / {niche.upper()}")
        headline = _esc(sl.get("headline") or creative.get("title") or "")
        body = _esc(sl.get("body") or "")
        chip = _esc(sl.get("highlight_chip") or "")
        num_str = f"{idx + 1:02d}"

        role_body = ""
        if role == "contrast":
            role_body = f"""
            <div class="compare-grid">
              <div class="compare-col old-col">
                <div class="col-pill old-pill">OLD PLAYBOOK ✕</div>
                <p>Generic claims, copy-paste templates, chasing surface clicks instead of buyer clarity.</p>
              </div>
              <div class="compare-col new-col">
                <div class="col-pill new-pill">{brand} SHIFT ✓</div>
                <p>{body}</p>
              </div>
            </div>
            """
        elif role == "step":
            role_body = f"""
            <div class="bento-box">
              <div class="bento-step-row"><span class="step-dot">01</span><span>Audit where the buyer loses conviction</span></div>
              <div class="bento-step-row"><span class="step-dot">02</span><span>{body}</span></div>
              <div class="bento-step-row"><span class="step-dot">03</span><span>Measure save rate & inbound reply quality</span></div>
            </div>
            """
        elif role == "cta":
            role_body = f"""
            <div class="cta-card">
              <p class="body-copy">{body}</p>
              <div class="cta-button-row">
                <span class="cta-btn">{chip or f"Follow @{handle}"}</span>
                <span class="cta-meta">Save this deck for your sprint →</span>
              </div>
            </div>
            """
        else:
            role_body = f"""
            <div class="editorial-body">
              <p class="body-copy">{body}</p>
              {f'<div class="glass-callout"><span class="pulse-dot"></span><span>{chip}</span></div>' if chip else ''}
            </div>
            """

        cards_html.append(
            f"""
            <section class="slide{' active' if idx == 0 else ''}" data-idx="{idx}">
              <div class="mesh-orb orb-1"></div>
              <div class="mesh-orb orb-2"></div>
              <div class="watermark-num">{num_str}</div>
              <header class="slide-head">
                <div class="brand-crest">
                  {_logo_badge_html(goals, "crest-badge", 28)}
                  <div>
                    <div class="crest-name">{brand}</div>
                    <div class="crest-sub">@{handle} · {platform}</div>
                  </div>
                </div>
                <span class="slide-counter">{num_str} / {total:02d}</span>
              </header>
              <main class="slide-main">
                <div class="kicker">{kicker}</div>
                <h1 class="headline{' hero-h' if idx == 0 else ''}">{headline}</h1>
                <div class="accent-bar"></div>
                {role_body}
              </main>
              <footer class="slide-foot">
                <span>{niche}</span>
                <span>Swipe {idx + 1}/{total} →</span>
              </footer>
            </section>
            """
        )

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>{_esc(creative.get('title') or 'Carousel Deck')} — {brand}</title>
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  :root {{
    --bg: {tok['bg']};
    --bg2: {tok['bg2']};
    --surface: {tok['surface']};
    --text: {tok['text']};
    --muted: {tok['muted']};
    --accent: {tok['accent']};
    --accent-soft: {tok['accentSoft']};
    --border: {tok['border']};
    --grid: {tok['grid']};
    --badge-text: {tok['badgeText']};
  }}
  body {{
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #050507;
    color: var(--text);
    display: flex;
    flex-direction: column;
    align-items: center;
    min-height: 100vh;
    padding: 10px 8px 18px;
  }}
  .toolbar {{
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    max-width: 440px;
    margin-bottom: 10px;
    padding: 6px 10px;
    border-radius: 12px;
    background: rgba(24,24,27,0.92);
    border: 1px solid rgba(255,255,255,0.1);
    color: #e4e4e7;
    font-size: 11px;
  }}
  .toolbar button {{
    background: rgba(255,255,255,0.08);
    color: #fff;
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 8px;
    padding: 4px 9px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }}
  .toolbar button:hover {{ background: var(--accent); border-color: var(--accent); }}
  .deck {{ width: 100%; max-width: 440px; }}
  .deck.grid-mode {{
    max-width: 940px;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 14px;
  }}
  .slide {{
    display: none;
    position: relative;
    aspect-ratio: 4 / 5;
    width: 100%;
    border-radius: 20px;
    overflow: hidden;
    background:
      linear-gradient(to right, var(--grid) 1px, transparent 1px),
      linear-gradient(to bottom, var(--grid) 1px, transparent 1px),
      linear-gradient(155deg, var(--bg) 0%, var(--bg2) 100%);
    background-size: 28px 28px, 28px 28px, 100% 100%;
    border: 1px solid var(--border);
    box-shadow: 0 24px 60px rgba(0,0,0,0.45);
    padding: 24px 24px 18px;
    flex-direction: column;
    justify-content: space-between;
    page-break-after: always;
  }}
  .slide.active, .deck.grid-mode .slide {{ display: flex; animation: slideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1); }}
  @keyframes slideIn {{
    from {{ opacity: 0; transform: translateY(10px) scale(0.985); }}
    to {{ opacity: 1; transform: translateY(0) scale(1); }}
  }}
  .mesh-orb {{
    position: absolute;
    border-radius: 999px;
    filter: blur(55px);
    pointer-events: none;
    z-index: 0;
  }}
  .orb-1 {{ width: 240px; height: 240px; top: -90px; right: -70px; background: var(--accent); opacity: 0.24; }}
  .orb-2 {{ width: 180px; height: 180px; bottom: -70px; left: -60px; background: var(--accent); opacity: 0.14; }}
  .watermark-num {{
    position: absolute;
    right: 16px;
    bottom: 24px;
    font-size: 112px;
    font-weight: 900;
    letter-spacing: -0.06em;
    line-height: 0.85;
    color: var(--text);
    opacity: 0.045;
    pointer-events: none;
    user-select: none;
  }}
  .slide-head, .slide-main, .slide-foot {{ position: relative; z-index: 2; }}
  .slide-head {{ display: flex; align-items: center; justify-content: space-between; gap: 10px; }}
  .brand-crest {{ display: flex; align-items: center; gap: 9px; }}
  .crest-badge {{
    width: 28px; height: 28px; border-radius: 9px;
    background: var(--accent); color: #fff;
    display: flex; align-items: center; justify-content: center;
    font-weight: 800; font-size: 13px;
    box-shadow: 0 4px 14px var(--accent-soft);
  }}
  .crest-name {{ font-size: 12px; font-weight: 700; letter-spacing: -0.01em; }}
  .crest-sub {{ font-size: 10px; color: var(--muted); }}
  .slide-counter {{
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    font-weight: 700;
    padding: 4px 9px;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--muted);
  }}
  .slide-main {{ margin: auto 0; display: flex; flex-direction: column; gap: 12px; }}
  .kicker {{
    display: inline-block;
    align-self: flex-start;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--accent-soft);
    border: 1px solid var(--border);
    color: var(--badge-text);
  }}
  .headline {{
    font-size: 24px;
    line-height: 1.14;
    font-weight: 800;
    letter-spacing: -0.03em;
  }}
  .headline.hero-h {{ font-size: 27px; }}
  .accent-bar {{ width: 52px; height: 4px; border-radius: 99px; background: var(--accent); }}
  .body-copy {{ font-size: 14px; line-height: 1.55; color: var(--muted); font-weight: 500; }}
  .editorial-body {{ display: flex; flex-direction: column; gap: 14px; }}
  .glass-callout {{
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 13px;
    border-radius: 12px;
    background: var(--surface);
    border: 1px solid var(--border);
    backdrop-filter: blur(12px);
    font-size: 12px;
    font-weight: 600;
    color: var(--text);
  }}
  .pulse-dot {{
    width: 8px; height: 8px; border-radius: 999px;
    background: var(--accent);
    box-shadow: 0 0 0 4px var(--accent-soft);
    flex-shrink: 0;
  }}
  .compare-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }}
  .compare-col {{
    padding: 12px;
    border-radius: 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--muted);
  }}
  .compare-col.new-col {{ border-color: var(--accent); background: var(--accent-soft); color: var(--text); }}
  .col-pill {{ font-size: 9.5px; font-weight: 800; letter-spacing: 0.06em; margin-bottom: 6px; }}
  .old-pill {{ color: #fb7185; }}
  .new-pill {{ color: #34d399; }}
  .bento-box {{ display: flex; flex-direction: column; gap: 8px; }}
  .bento-step-row {{
    display: flex; align-items: flex-start; gap: 10px;
    padding: 9px 11px; border-radius: 12px;
    background: var(--surface); border: 1px solid var(--border);
    font-size: 12px; line-height: 1.38; color: var(--text);
  }}
  .step-dot {{
    font-family: ui-monospace, monospace;
    font-size: 10px; font-weight: 800;
    padding: 2px 6px; border-radius: 6px;
    background: var(--accent); color: #fff; flex-shrink: 0;
  }}
  .cta-card {{ display: flex; flex-direction: column; gap: 14px; }}
  .cta-button-row {{ display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }}
  .cta-btn {{
    padding: 10px 16px; border-radius: 12px;
    background: var(--accent); color: #fff;
    font-weight: 700; font-size: 13px;
    box-shadow: 0 10px 24px var(--accent-soft);
  }}
  .cta-meta {{ font-size: 11px; color: var(--muted); }}
  .slide-foot {{
    display: flex; align-items: center; justify-content: space-between;
    border-top: 1px solid var(--border);
    padding-top: 10px;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--muted);
  }}
  @media print {{
    body {{ background: #fff; padding: 0; }}
    .toolbar {{ display: none !important; }}
    .deck {{ max-width: none; display: grid; grid-template-columns: 1fr; gap: 12px; }}
    .slide {{ display: flex !important; box-shadow: none; }}
  }}
</style>
</head>
<body>
  <div class="toolbar">
    <div style="display:flex;gap:6px;align-items:center;">
      <button id="prevBtn" type="button">← Prev</button>
      <span id="idxLbl">1 / {total}</span>
      <button id="nextBtn" type="button">Next →</button>
    </div>
    <div style="display:flex;gap:6px;">
      <button id="gridBtn" type="button">All {total} Slides</button>
      <button id="printBtn" type="button">Export PDF</button>
    </div>
  </div>
  <div id="deck" class="deck">
    {"".join(cards_html)}
  </div>
  <script>
    (function() {{
      var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
      var deck = document.getElementById('deck');
      var lbl = document.getElementById('idxLbl');
      var idx = 0;
      function show(n) {{
        idx = (n + slides.length) % slides.length;
        slides.forEach(function(s, i) {{ s.classList.toggle('active', i === idx); }});
        lbl.textContent = (idx + 1) + ' / ' + slides.length;
      }}
      document.getElementById('prevBtn').onclick = function() {{ deck.classList.remove('grid-mode'); show(idx - 1); }};
      document.getElementById('nextBtn').onclick = function() {{ deck.classList.remove('grid-mode'); show(idx + 1); }};
      document.getElementById('gridBtn').onclick = function() {{ deck.classList.toggle('grid-mode'); }};
      document.getElementById('printBtn').onclick = function() {{ window.print(); }};
      document.addEventListener('keydown', function(e) {{
        if (e.key === 'ArrowRight') {{ deck.classList.remove('grid-mode'); show(idx + 1); }}
        if (e.key === 'ArrowLeft') {{ deck.classList.remove('grid-mode'); show(idx - 1); }}
      }});
    }})();
  </script>
</body>
</html>"""


def render_motion_video_html(
    creative: dict[str, Any],
    production_kit: dict[str, Any],
    goals: dict[str, Any],
    theme: str | None = None,
) -> str:
    """Render an interactive 9:16 HTML5/CSS3 agency motion-graphic reel sequence without debug labels."""
    vscript = production_kit.get("video_script") or {}
    gb = creative.get("graphic_brief") or {}
    raw_brand = str(goals.get("brand_name") or gb.get("brand_name") or "Brand").strip()
    clean_brand = str(gb.get("brand_name") or raw_brand) if raw_brand.lower() in ("my brand", "reach brand") else raw_brand
    brand = _esc(clean_brand)
    niche = _esc(goals.get("niche") or "Growth")
    handle = _esc(re.sub(r"[^a-z0-9_]", "", clean_brand.lower()) or "brand")
    safe_goals = {**goals, "brand_name": clean_brand}

    def _clean(txt: Any) -> str:
        s = str(txt or "")
        for bad, rep in [
            ("BRAND MONOGRAM END CARD", clean_brand),
            ("Accent crest outro slam", clean_brand),
            ("Save + Follow My Brand", f"Work with {clean_brand}"),
            ("My Brand", clean_brand),
        ]:
            s = s.replace(bad, rep)
        return s.strip()

    scenes = list(vscript.get("scenes") or [])
    if not scenes:
        scenes = [
            {"timecode": "0:00 - 0:04", "beat": "Hook", "spoken_line": creative.get("hook_line_1") or creative.get("title") or "", "on_screen_text": creative.get("hook_line_1") or creative.get("title") or ""},
            {"timecode": "0:04 - 0:15", "beat": "Friction", "spoken_line": creative.get("hook_line_2") or niche, "on_screen_text": f"Why {goals.get('niche') or 'teams'} stall"},
            {"timecode": "0:15 - 0:30", "beat": "Mechanism", "spoken_line": goals.get("what_we_do") or f"{clean_brand} workflow", "on_screen_text": f"{clean_brand} Architecture"},
            {"timecode": "0:30 - 0:40", "beat": "CTA", "spoken_line": f"Explore how {clean_brand} simplifies {goals.get('niche') or 'growth'}.", "on_screen_text": f"Work with {clean_brand}"},
        ]

    chosen_theme = theme or production_kit.get("design_theme") or "indigo_obsidian"
    tok = _theme_tokens(chosen_theme, goals.get("brand_primary_hex"), goals.get("brand_accent_hex"))
    total_scenes = len(scenes)
    seg_bars = "".join(
        f'<div class="seg"><div class="seg-fill" data-seg="{i}"></div></div>'
        for i in range(total_scenes)
    )

    scene_doms: list[str] = []
    for i, sc in enumerate(scenes):
        ost = _esc(_clean(sc.get("on_screen_text") or sc.get("spoken_line") or creative.get("title") or ""))
        spoken = _esc(_clean(sc.get("spoken_line") or ""))
        cue = _esc(_clean(sc.get("broll_cue") or goals.get("niche") or "Workflow"))
        is_last = i == total_scenes - 1 and total_scenes >= 2
        if i == 0:
            visual_block = f'<div class="hero-stage"><div class="kicker-tag">{niche}</div><h2 class="hero-headline">{ost}</h2><div class="sweep-line"></div><p class="hero-sub">{spoken}</p></div>'
        elif is_last:
            visual_block = f'<div class="end-stage"><div class="end-logo-ring">{_logo_badge_html(safe_goals, "end-crest", 56)}</div><div class="end-brand">{brand}</div><h2 class="end-cta">{ost or ("Connect with " + brand)}</h2><div class="end-handle-pill">@{handle} · {niche}</div></div>'
        elif i % 3 == 1:
            visual_block = f'<div class="bento-stage"><h2 class="mid-headline">{ost}</h2><div class="ui-panel"><div class="ui-top"><span class="ui-dots"><i></i><i></i><i></i></span><span class="ui-badge">LIVE DIAGNOSTIC</span></div><div class="ui-row"><span class="ui-lbl">Buyer Friction</span><span class="ui-val warn">Detected</span></div><div class="ui-bar"><span class="fill-warn"></span></div><div class="ui-row" style="margin-top:8px"><span class="ui-lbl">{cue[:34]}</span><span class="ui-val ok">Fixable</span></div><div class="ui-bar"><span class="fill-ok"></span></div></div></div>'
        elif i % 3 == 2:
            visual_block = f'<div class="flow-stage"><h2 class="mid-headline">{ost}</h2><div class="flow-nodes"><div class="f-node"><span class="f-num">01</span><span>Signal</span></div><div class="f-pulse"></div><div class="f-node active-node"><span class="f-num">02</span><span>{brand}</span></div><div class="f-pulse"></div><div class="f-node"><span class="f-num">03</span><span>Impact</span></div></div><div class="glass-note">{cue}</div></div>'
        else:
            visual_block = f'<div class="compare-stage"><h2 class="mid-headline">{ost}</h2><div class="cmp-cards"><div class="cmp-card old"><span class="cmp-tag">BEFORE</span><p>Generic static outreach</p><div class="meter"><span style="width:32%"></span></div></div><div class="cmp-card new"><span class="cmp-tag">{brand}</span><p>{cue[:42]}</p><div class="meter"><span style="width:92%"></span></div></div></div></div>'

        caption_bar = f'<div class="caption-strip"><p>{spoken}</p></div>' if (not is_last and spoken) else ""
        scene_doms.append(f'<article class="scene{" active" if i == 0 else ""}" data-scene="{i}"><div class="stage-wrap">{visual_block}</div>{caption_bar}</article>')

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>{_esc(_clean(vscript.get('cover_title') or creative.get('title') or 'Motion Reel'))} — {brand}</title>
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  :root {{
    --bg: {tok['bg']}; --bg2: {tok['bg2']}; --surface: {tok['surface']};
    --text: {tok['text']}; --muted: {tok['muted']}; --accent: {tok['accent']};
    --accent-soft: {tok['accentSoft']}; --border: {tok['border']}; --grid: {tok['grid']};
  }}
  body {{ font-family: Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:#050507; color:var(--text); display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:100vh; padding:8px; }}
  .phone-frame {{ position:relative; width:100%; max-width:340px; aspect-ratio:9/16; border-radius:26px; overflow:hidden; background:radial-gradient(circle at 80% 18%,var(--accent-soft),transparent 52%),radial-gradient(circle at 18% 82%,var(--accent-soft),transparent 52%),linear-gradient(165deg,var(--bg) 0%,var(--bg2) 100%); border:1px solid var(--border); box-shadow:0 28px 70px rgba(0,0,0,0.6); display:flex; flex-direction:column; padding:14px 16px; }}
  .glow-orb {{ position:absolute; width:220px; height:220px; border-radius:999px; background:var(--accent); opacity:.18; filter:blur(52px); top:-60px; right:-60px; animation:orbFloat 7s ease-in-out infinite alternate; pointer-events:none; }}
  @keyframes orbFloat {{ 0% {{ transform:translate(0,0) scale(1); }} 100% {{ transform:translate(-40px,60px) scale(1.18); }} }}
  .top-hud {{ position:relative; z-index:4; display:flex; flex-direction:column; gap:9px; }}
  .seg-bars {{ display:grid; grid-template-columns:repeat({total_scenes},1fr); gap:5px; }}
  .seg {{ height:3.5px; border-radius:99px; background:rgba(255,255,255,0.16); overflow:hidden; }}
  .seg-fill {{ height:100%; width:0%; background:var(--accent); border-radius:99px; transition:width 0.18s linear; }}
  .brand-row {{ display:flex; align-items:center; justify-content:space-between; font-size:11px; }}
  .brand-left {{ display:flex; align-items:center; gap:8px; font-weight:700; }}
  .av {{ width:24px; height:24px; border-radius:8px; background:var(--accent); color:#fff; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:800; }}
  .live-pill {{ font-size:9px; font-weight:700; letter-spacing:0.06em; text-transform:uppercase; color:var(--muted); padding:3px 8px; border-radius:999px; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.1); }}
  .scene {{ display:none; flex:1; flex-direction:column; justify-content:space-between; padding-top:10px; position:relative; z-index:3; }}
  .scene.active {{ display:flex; }}
  .stage-wrap {{ margin:auto 0; width:100%; }}
  .kicker-tag {{ display:inline-block; padding:4px 10px; border-radius:999px; background:var(--accent-soft); border:1px solid var(--border); font-size:9.5px; font-weight:800; letter-spacing:0.08em; text-transform:uppercase; color:#e0e7ff; margin-bottom:12px; }}
  .hero-headline {{ font-size:26px; line-height:1.08; font-weight:900; letter-spacing:-0.035em; animation:slamIn 0.5s cubic-bezier(0.16,1,0.3,1) both; }}
  .sweep-line {{ height:4px; width:72px; border-radius:99px; background:var(--accent); margin:14px 0; animation:growBar 0.7s 0.15s cubic-bezier(0.16,1,0.3,1) both; }}
  @keyframes growBar {{ from {{ width:0; opacity:0; }} to {{ width:72px; opacity:1; }} }}
  .hero-sub {{ font-size:12.5px; line-height:1.45; color:var(--muted); animation:subFade 0.5s 0.2s ease both; }}
  .mid-headline {{ font-size:21px; line-height:1.15; font-weight:850; letter-spacing:-0.03em; margin-bottom:14px; animation:slamIn 0.48s cubic-bezier(0.16,1,0.3,1) both; }}
  .ui-panel {{ border-radius:16px; background:rgba(15,18,32,0.86); border:1px solid var(--border); padding:12px; box-shadow:0 16px 32px rgba(0,0,0,0.38); animation:cardSlide 0.55s 0.12s cubic-bezier(0.16,1,0.3,1) both; }}
  .ui-top {{ display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; }}
  .ui-dots {{ display:flex; gap:4px; }}
  .ui-dots i {{ width:6px; height:6px; border-radius:99px; background:rgba(255,255,255,0.22); display:block; }}
  .ui-badge {{ font-size:8.5px; font-weight:800; letter-spacing:0.06em; color:var(--accent); }}
  .ui-row {{ display:flex; justify-content:space-between; font-size:10.5px; margin-bottom:4px; }}
  .ui-lbl {{ color:var(--muted); }}
  .ui-val.warn {{ color:#fb7185; font-weight:700; }}
  .ui-val.ok {{ color:#34d399; font-weight:700; }}
  .ui-bar {{ height:6px; border-radius:99px; background:rgba(255,255,255,0.08); overflow:hidden; }}
  .fill-warn {{ display:block; height:100%; width:68%; background:#fb7185; border-radius:99px; animation:barGrow 1s 0.2s ease both; }}
  .fill-ok {{ display:block; height:100%; width:92%; background:#34d399; border-radius:99px; animation:barGrow 1.1s 0.35s ease both; }}
  @keyframes barGrow {{ from {{ transform:scaleX(0); transform-origin:left; }} to {{ transform:scaleX(1); transform-origin:left; }} }}
  .flow-nodes {{ display:flex; align-items:center; justify-content:space-between; gap:6px; margin-bottom:12px; animation:cardSlide 0.55s 0.1s cubic-bezier(0.16,1,0.3,1) both; }}
  .f-node {{ flex:1; padding:10px 6px; border-radius:12px; background:rgba(255,255,255,0.05); border:1px solid var(--border); display:flex; flex-direction:column; align-items:center; gap:4px; font-size:10px; font-weight:700; }}
  .f-node.active-node {{ background:var(--accent-soft); border-color:var(--accent); }}
  .f-num {{ font-size:9px; color:var(--accent); font-family:ui-monospace,monospace; }}
  .f-pulse {{ width:14px; height:2px; background:var(--accent); border-radius:99px; animation:pulseLine 1.2s infinite; }}
  @keyframes pulseLine {{ 0%,100% {{ opacity:0.3; }} 50% {{ opacity:1; }} }}
  .glass-note {{ padding:10px 12px; border-radius:12px; background:rgba(255,255,255,0.05); border:1px solid var(--border); font-size:11px; color:var(--muted); line-height:1.4; }}
  .cmp-cards {{ display:grid; grid-template-columns:1fr 1fr; gap:8px; animation:cardSlide 0.55s 0.12s cubic-bezier(0.16,1,0.3,1) both; }}
  .cmp-card {{ padding:10px; border-radius:14px; background:rgba(255,255,255,0.04); border:1px solid var(--border); font-size:10.5px; display:flex; flex-direction:column; gap:6px; }}
  .cmp-card.new {{ background:var(--accent-soft); border-color:var(--accent); }}
  .cmp-tag {{ font-size:8.5px; font-weight:800; letter-spacing:0.06em; color:var(--accent); }}
  .meter {{ height:5px; border-radius:99px; background:rgba(255,255,255,0.1); overflow:hidden; margin-top:auto; }}
  .meter span {{ display:block; height:100%; background:var(--accent); border-radius:99px; animation:barGrow 1s 0.25s ease both; }}
  .end-stage {{ display:flex; flex-direction:column; align-items:center; text-align:center; gap:12px; animation:slamIn 0.55s cubic-bezier(0.16,1,0.3,1) both; }}
  .end-logo-ring {{ padding:10px; border-radius:20px; background:rgba(255,255,255,0.07); border:1px solid var(--border); box-shadow:0 0 32px var(--accent-soft); }}
  .end-crest {{ width:56px; height:56px; border-radius:14px; background:var(--accent); color:#fff; display:flex; align-items:center; justify-content:center; font-size:24px; font-weight:900; }}
  .end-brand {{ font-size:18px; font-weight:900; letter-spacing:-0.02em; }}
  .end-cta {{ font-size:20px; line-height:1.18; font-weight:800; max-width:260px; }}
  .end-handle-pill {{ padding:6px 14px; border-radius:999px; background:var(--accent); color:#fff; font-size:11px; font-weight:700; }}
  @keyframes slamIn {{ 0% {{ opacity:0; transform:translateY(18px) scale(0.94); filter:blur(5px); }} 100% {{ opacity:1; transform:translateY(0) scale(1); filter:blur(0); }} }}
  @keyframes cardSlide {{ 0% {{ opacity:0; transform:translateX(-12px); }} 100% {{ opacity:1; transform:translateX(0); }} }}
  @keyframes subFade {{ from {{ opacity:0; transform:translateY(6px); }} to {{ opacity:1; transform:translateY(0); }} }}
  .caption-strip {{ padding:8px 11px; border-radius:12px; background:rgba(7,8,13,0.82); border:1px solid rgba(255,255,255,0.12); text-align:center; animation:subFade 0.4s ease both; }}
  .caption-strip p {{ font-size:11.5px; line-height:1.38; font-weight:600; color:#fafafa; }}
  .player-bar {{ position:relative; z-index:5; display:flex; align-items:center; justify-content:space-between; margin-top:8px; padding-top:8px; border-top:1px solid var(--border); }}
  .player-bar button {{ background:rgba(255,255,255,0.1); color:#fff; border:1px solid rgba(255,255,255,0.15); border-radius:8px; padding:4px 10px; font-size:10.5px; font-weight:600; cursor:pointer; }}
  .player-bar button:hover {{ background:var(--accent); border-color:var(--accent); }}
</style>
</head>
<body>
  <div class="phone-frame">
    <div class="glow-orb"></div>
    <div class="top-hud">
      <div class="seg-bars">{seg_bars}</div>
      <div class="brand-row">
        <div class="brand-left">
          {_logo_badge_html(safe_goals, "av", 24)}
          <span>{brand}</span>
        </div>
        <span class="live-pill">@{handle}</span>
      </div>
    </div>
    {"".join(scene_doms)}
    <div class="player-bar">
      <button id="playBtn" type="button">Pause Motion</button>
      <span id="scLbl" style="font-size:10px;color:var(--muted);">Scene 1 / {total_scenes}</span>
      <button id="nextScBtn" type="button">Next Scene →</button>
    </div>
  </div>
  <script>
    (function() {{
      var scenes = Array.prototype.slice.call(document.querySelectorAll('.scene'));
      var fills = Array.prototype.slice.call(document.querySelectorAll('.seg-fill'));
      var lbl = document.getElementById('scLbl');
      var playBtn = document.getElementById('playBtn');
      var idx = 0, pct = 0, playing = true;
      function activate(n) {{
        idx = (n + scenes.length) % scenes.length;
        pct = 0;
        scenes.forEach(function(s, i) {{ s.classList.toggle('active', i === idx); }});
        fills.forEach(function(f, i) {{ f.style.width = i < idx ? '100%' : '0%'; }});
        lbl.textContent = 'Scene ' + (idx + 1) + ' / ' + scenes.length;
      }}
      setInterval(function() {{
        if (!playing) return;
        pct += 3.2;
        if (fills[idx]) fills[idx].style.width = Math.min(100, pct) + '%';
        if (pct >= 100) activate(idx + 1);
      }}, 130);
      playBtn.onclick = function() {{
        playing = !playing;
        playBtn.textContent = playing ? 'Pause Motion' : 'Play Motion';
      }};
      document.getElementById('nextScBtn').onclick = function() {{ activate(idx + 1); }};
    }})();
  </script>
</body>
</html>"""


def render_single_image_html(
    creative: dict[str, Any],
    goals: dict[str, Any],
    theme: str | None = None,
) -> str:
    """Render a crisp 4:5 (1080x1350 aspect) standalone branded image creative stamped with the Brand Logo."""
    chosen_theme = theme or "dark_editorial"
    tok = _theme_tokens(chosen_theme, goals.get("brand_primary_hex"), goals.get("brand_accent_hex"))
    gb = creative.get("graphic_brief") or {}
    brand = _esc(goals.get("brand_name") or "Brand")
    handle = _esc(re.sub(r"[^a-z0-9_]", "", (goals.get("brand_name") or "brand").lower()) or "brand")
    kicker = _esc(gb.get("stat_callout") or f"{goals.get('niche') or 'Playbook'}".upper())
    headline = _esc(gb.get("headline") or creative.get("hook_line_1") or creative.get("title") or "")
    sub = _esc(gb.get("subheadline") or creative.get("hook_line_2") or "")
    pts = [str(p) for p in (gb.get("key_points") or [])][:4]
    pts_html = "".join(
        f'<div class="pt"><span class="pt-num">0{i + 1}</span><span>{_esc(p)}</span></div>'
        for i, p in enumerate(pts)
    )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>{headline} — {brand}</title>
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  :root {{
    --bg: {tok['bg']}; --bg2: {tok['bg2']}; --surface: {tok['surface']};
    --text: {tok['text']}; --muted: {tok['muted']}; --accent: {tok['accent']};
    --accent-soft: {tok['accentSoft']}; --border: {tok['border']}; --grid: {tok['grid']};
  }}
  body {{
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: #050507; color: var(--text);
    display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 10px;
  }}
  .poster {{
    position: relative; width: 100%; max-width: 440px; aspect-ratio: 4 / 5;
    border-radius: 22px; overflow: hidden;
    background:
      linear-gradient(to right, var(--grid) 1px, transparent 1px),
      linear-gradient(to bottom, var(--grid) 1px, transparent 1px),
      radial-gradient(circle at 85% 12%, var(--accent-soft), transparent 50%),
      linear-gradient(155deg, var(--bg) 0%, var(--bg2) 100%);
    background-size: 28px 28px, 28px 28px, 100% 100%, 100% 100%;
    border: 1px solid var(--border); padding: 24px;
    display: flex; flex-direction: column; justify-content: space-between;
    box-shadow: 0 26px 64px rgba(0,0,0,0.5);
  }}
  .head {{ display: flex; align-items: center; justify-content: space-between; gap: 10px; }}
  .brand-row {{ display: flex; align-items: center; gap: 9px; font-size: 12px; font-weight: 700; }}
  .badge {{
    width: 28px; height: 28px; border-radius: 9px; background: var(--accent); color: #fff;
    display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px;
  }}
  .pill {{
    font-family: ui-monospace, monospace; font-size: 9.5px; font-weight: 700;
    padding: 4px 10px; border-radius: 999px; background: var(--accent-soft);
    border: 1px solid var(--border); color: var(--text); text-transform: uppercase;
  }}
  .title {{ font-size: 25px; line-height: 1.12; font-weight: 850; letter-spacing: -0.03em; margin-top: 12px; }}
  .sub {{ font-size: 13px; color: var(--muted); line-height: 1.45; margin-top: 8px; }}
  .pts {{ display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }}
  .pt {{
    display: flex; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 12px;
    background: var(--surface); border: 1px solid var(--border); font-size: 11.5px; line-height: 1.35;
  }}
  .pt-num {{
    font-family: ui-monospace, monospace; font-size: 10px; font-weight: 800;
    padding: 2px 6px; border-radius: 6px; background: var(--accent); color: #fff; flex-shrink: 0;
  }}
  .foot {{
    display: flex; align-items: center; justify-content: space-between;
    border-top: 1px solid var(--border); padding-top: 10px; font-size: 10.5px; color: var(--muted); font-weight: 600;
  }}
</style>
</head>
<body>
  <article class="poster">
    <div>
      <header class="head">
        <div class="brand-row">
          {_logo_badge_html(goals, "badge", 28)}
          <div><div>{brand}</div><div style="font-size:10px;color:var(--muted);font-weight:500;">@{handle}</div></div>
        </div>
        <span class="pill">{kicker}</span>
      </header>
      <h1 class="title">{headline}</h1>
      <p class="sub">{sub}</p>
      <div class="pts">{pts_html}</div>
    </div>
    <footer class="foot">
      <span>{brand} · Brand Visual</span>
      <span>{_esc(str(creative.get('platform') or 'LINKEDIN').upper())}</span>
    </footer>
  </article>
</body>
</html>"""
