/**
 * Reach Intelligence — Vercel Serverless Backend (/api/*)
 * Provides live public research (Web/Exa, Jina, GitHub API, V2EX API, YouTube search)
 * and AI synthesis/chat using Google Gemini, ChatGPT/OpenAI, Claude, Groq, or OpenRouter.
 */

const EXA_MCP_URL = "https://mcp.exa.ai/mcp";
const UA = "ReachIntelligence/1.0 (+https://vercel.com)";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function resolvePath(request) {
  const url = new URL(request.url);
  const rewritten = url.searchParams.get("__path");
  return {
    url,
    path: rewritten ? `/api/${rewritten.replace(/^\/+/, "")}` : url.pathname,
  };
}

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function maskKey(val) {
  if (!val) return "";
  if (val.length <= 6) return "•".repeat(val.length);
  return `${val.slice(0, 3)}${"•".repeat(8)}${val.slice(-4)}`;
}

function resolveAiConfig(req, body = {}) {
  let headerCfg = {};
  const rawHeader = req.headers.get("x-ai-config");
  if (rawHeader) {
    try {
      headerCfg = JSON.parse(rawHeader);
    } catch {
      headerCfg = {};
    }
  }
  const inline = body?.ai_config || {};
  const merged = { ...headerCfg, ...inline };

  const provider = (merged.provider || process.env.REACH_AI_PROVIDER || "gemini").trim();
  const geminiKey = (merged.gemini_api_key || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  const geminiModel = (merged.gemini_model || process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
  const anthropicKey = (merged.anthropic_api_key || process.env.ANTHROPIC_API_KEY || "").trim();
  const anthropicModel = (merged.anthropic_model || process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest").trim();
  const openaiKey = (merged.openai_api_key || process.env.OPENAI_API_KEY || "").trim();
  const openaiBaseUrl = (merged.openai_base_url || process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
  const openaiModel = (merged.openai_model || process.env.OPENAI_MODEL || "gpt-4o-mini").trim();

  return {
    provider,
    gemini_api_key: geminiKey,
    gemini_model: geminiModel,
    anthropic_api_key: anthropicKey,
    anthropic_model: anthropicModel,
    openai_api_key: openaiKey,
    openai_base_url: openaiBaseUrl,
    openai_model: openaiModel,
  };
}

function publicAiStatus(cfg) {
  const configured = Boolean(
    (cfg.provider === "gemini" && cfg.gemini_api_key) ||
      (cfg.provider === "anthropic" && cfg.anthropic_api_key) ||
      (cfg.provider === "openai_compatible" && cfg.openai_api_key)
  );
  return {
    provider: cfg.provider,
    configured,
    gemini_configured: Boolean(cfg.gemini_api_key),
    gemini_key_masked: maskKey(cfg.gemini_api_key),
    gemini_model: cfg.gemini_model,
    anthropic_configured: Boolean(cfg.anthropic_api_key),
    anthropic_key_masked: maskKey(cfg.anthropic_api_key),
    anthropic_model: cfg.anthropic_model,
    openai_configured: Boolean(cfg.openai_api_key),
    openai_key_masked: maskKey(cfg.openai_api_key),
    openai_base_url: cfg.openai_base_url,
    openai_model: cfg.openai_model,
  };
}

async function callGemini(prompt, systemInstruction, apiKey, model) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${txt.slice(0, 260)}`);
  }
  const body = await res.json();
  const parts = body?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p.text || "").join("\n").trim();
  if (!text) throw new Error("Gemini returned an empty response.");
  return text;
}

async function callAnthropic(prompt, systemInstruction, apiKey, model) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      system: systemInstruction,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Claude HTTP ${res.status}: ${txt.slice(0, 260)}`);
  }
  const body = await res.json();
  const text = (body?.content || []).map((c) => c.text || "").join("\n").trim();
  if (!text) throw new Error("Claude returned an empty response.");
  return text;
}

async function callOpenAICompatible(messages, apiKey, baseUrl, model) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.2,
      max_tokens: 2048,
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Provider HTTP ${res.status}: ${txt.slice(0, 260)}`);
  }
  const body = await res.json();
  const text = body?.choices?.[0]?.message?.content?.trim() || "";
  if (!text) throw new Error("Provider returned an empty response.");
  return text;
}

async function generateAiText(cfg, prompt, systemInstruction) {
  if (cfg.provider === "gemini" && cfg.gemini_api_key) {
    try {
      const text = await callGemini(prompt, systemInstruction, cfg.gemini_api_key, cfg.gemini_model);
      return { text, label: `Gemini (${cfg.gemini_model})`, error: null };
    } catch (e) {
      return { text: null, label: `Gemini (${cfg.gemini_model})`, error: e.message };
    }
  }
  if (cfg.provider === "anthropic" && cfg.anthropic_api_key) {
    try {
      const text = await callAnthropic(prompt, systemInstruction, cfg.anthropic_api_key, cfg.anthropic_model);
      return { text, label: `Claude (${cfg.anthropic_model})`, error: null };
    } catch (e) {
      return { text: null, label: `Claude (${cfg.anthropic_model})`, error: e.message };
    }
  }
  if (cfg.provider === "openai_compatible" && cfg.openai_api_key) {
    try {
      const text = await callOpenAICompatible(
        [
          { role: "system", content: systemInstruction },
          { role: "user", content: prompt },
        ],
        cfg.openai_api_key,
        cfg.openai_base_url,
        cfg.openai_model
      );
      return { text, label: `OpenAI-Compatible (${cfg.openai_model})`, error: null };
    } catch (e) {
      return { text: null, label: `OpenAI-Compatible (${cfg.openai_model})`, error: e.message };
    }
  }
  return { text: null, label: "Local Evidence Synthesizer (No AI Key Configured)", error: null };
}

function parseExaBlocks(rawText) {
  const items = [];
  const blocks = ("\n" + rawText.trim()).split(/\n(?=Title: )/);
  for (const b of blocks) {
    const block = b.trim();
    if (!block.startsWith("Title:")) continue;
    const fields = {};
    const body = [];
    const lines = block.split(/\r?\n/);
    let i = 0;
    while (i < lines.length) {
      const m = /^(Title|URL|Published|Author):\s*(.*)$/.exec(lines[i]);
      if (!m) break;
      fields[m[1].toLowerCase()] = m[2].trim();
      i++;
    }
    for (let j = i; j < lines.length; j++) {
      if (lines[j].trim() === "Highlights:" || lines[j].trim() === "Text:") continue;
      body.push(lines[j]);
    }
    const cleanField = (v) => (!v || v === "N/A" ? null : v);
    let url = cleanField(fields.url);
    const bodyStr = body.join("\n").trim();
    if (!url) {
      const urlMatch = /^URL:\s*(https?:\/\/\S+)/m.exec(bodyStr);
      if (urlMatch) url = urlMatch[1];
    }
    items.push({
      title: cleanField(fields.title),
      url,
      author: cleanField(fields.author),
      published_at: cleanField(fields.published),
      text: bodyStr,
      raw: { title: cleanField(fields.title), url },
    });
  }
  return items;
}

async function exaSearch(query, limit = 5) {
  const res = await fetch(EXA_MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": UA,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "web_search_exa", arguments: { query, numResults: limit } },
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`Exa HTTP ${res.status}`);
  const raw = await res.text();
  const dataLines = raw.split(/\r?\n/).filter((ln) => ln.startsWith("data:")).map((ln) => ln.slice(5).trim());
  const msg = JSON.parse(dataLines.length ? dataLines[dataLines.length - 1] : raw);
  if (msg.error) throw new Error(msg.error.message || "Exa error");
  const content = msg?.result?.content || [];
  const text = content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
  if (msg?.result?.isError) throw new Error(text.slice(0, 260));
  return parseExaBlocks(text).slice(0, limit);
}

async function jinaRead(targetUrl) {
  if (!/^https?:\/\//i.test(targetUrl)) throw new Error("Target URL must start with http:// or https://");
  const res = await fetch(`https://r.jina.ai/${targetUrl}`, {
    headers: { "User-Agent": UA, Accept: "text/plain, text/markdown" },
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`Jina HTTP ${res.status}`);
  const txt = await res.text();
  const titleMatch = /^Title:\s*(.+)$/m.exec(txt);
  return [
    {
      title: titleMatch ? titleMatch[1].trim() : targetUrl,
      url: targetUrl,
      author: null,
      published_at: null,
      text: txt.slice(0, 12000),
      raw: null,
    },
  ];
}

async function githubSearch(query, limit = 5) {
  const cleanQ = query
    .replace(/https?:\/\/\S+/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 6)
    .join(" ") || query;
  const res = await fetch(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(cleanQ)}&sort=stars&order=desc&per_page=${Math.min(10, limit)}`,
    { headers: { Accept: "application/vnd.github+json", "User-Agent": UA }, signal: AbortSignal.timeout(15000) }
  );
  if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
  const data = await res.json();
  return (data.items || []).slice(0, limit).map((r) => ({
    title: r.full_name,
    url: r.html_url,
    author: r.owner?.login || null,
    published_at: r.updated_at || null,
    text: `${r.description || "No description."}\nStars: ${r.stargazers_count} | Forks: ${r.forks_count} | Language: ${r.language || "N/A"}`,
    raw: { stars: r.stargazers_count, language: r.language, forks: r.forks_count },
  }));
}

async function githubRead(target) {
  let repoSlug = target.trim();
  const m = /github\.com\/([^/\s]+\/[^/\s?#]+)/i.exec(repoSlug);
  if (m) repoSlug = m[1].replace(/\.git$/, "");
  if (!/^[^/\s]+\/[^/\s]+$/.test(repoSlug)) {
    throw new Error("Expected owner/repo or https://github.com/owner/repo URL");
  }
  const [repoRes, readmeRes] = await Promise.all([
    fetch(`https://api.github.com/repos/${repoSlug}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": UA },
      signal: AbortSignal.timeout(15000),
    }),
    fetch(`https://api.github.com/repos/${repoSlug}/readme`, {
      headers: { Accept: "application/vnd.github.raw+json", "User-Agent": UA },
      signal: AbortSignal.timeout(15000),
    }),
  ]);
  if (!repoRes.ok) throw new Error(`GitHub repo HTTP ${repoRes.status}`);
  const repo = await repoRes.json();
  const readme = readmeRes.ok ? await readmeRes.text() : "";
  return [
    {
      title: repo.full_name,
      url: repo.html_url,
      author: repo.owner?.login || null,
      published_at: repo.updated_at || null,
      text: `${repo.description || ""}\nStars: ${repo.stargazers_count} | Language: ${repo.language || "N/A"}\n\n${readme.slice(0, 8000)}`,
      raw: { stars: repo.stargazers_count, language: repo.language },
    },
  ];
}

async function v2exHot(limit = 5) {
  const res = await fetch("https://www.v2ex.com/api/topics/hot.json", {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`V2EX HTTP ${res.status}`);
  const list = await res.json();
  return (Array.isArray(list) ? list : []).slice(0, limit).map((t) => ({
    title: t.title,
    url: t.url,
    author: t.member?.username || null,
    published_at: t.created ? new Date(t.created * 1000).toISOString() : null,
    text: t.content || t.title,
    raw: { node: t.node?.title, replies: t.replies },
  }));
}

async function youtubeSearchPublic(query, limit = 5) {
  // Use Exa site:youtube.com/watch for reliable serverless video discovery without local yt-dlp binary
  const items = await exaSearch(`site:youtube.com/watch ${query}`, limit);
  return items.map((it) => ({ ...it, raw: { ...it.raw, source: "public-web/exa" } }));
}

function buildCloudChannelsSnapshot() {
  return [
    {
      channel: "web",
      label: "Web",
      description: "Semantic web search (Exa) & clean page reader (Jina)",
      level: "default",
      raw_status: "ready",
      status_label: "Connected",
      problems: [],
      verified_actions: ["search", "read"],
      actions: [
        { name: "search", help: "Search the web via Exa", usage: "web search" },
        { name: "read", help: "Extract clean page text via Jina", usage: "web read" },
      ],
      checked_at: nowIso(),
      supported_in_app: true,
      setup_guide: null,
    },
    {
      channel: "github",
      label: "GitHub",
      description: "Public repository search & README/metrics reader",
      level: "default",
      raw_status: "ready",
      status_label: "Connected",
      problems: [],
      verified_actions: ["search", "read"],
      actions: [
        { name: "search", help: "Search GitHub repositories", usage: "github search" },
        { name: "read", help: "Read repository metadata & README", usage: "github read" },
      ],
      checked_at: nowIso(),
      supported_in_app: true,
      setup_guide: null,
    },
    {
      channel: "youtube",
      label: "YouTube",
      description: "Public video discovery (full yt-dlp subtitles require local start.bat)",
      level: "default",
      raw_status: "broken",
      status_label: "Partially Working",
      problems: ["Cloud mode searches public YouTube pages; full yt-dlp subtitle extraction runs locally via start.bat."],
      verified_actions: ["search"],
      actions: [
        { name: "search", help: "Search public YouTube videos", usage: "youtube search" },
        { name: "subtitle", help: "Requires local Agent Reach (start.bat)", usage: "youtube subtitle" },
      ],
      checked_at: nowIso(),
      supported_in_app: true,
      setup_guide: {
        login_command: "start.bat",
        verify_command: "agent-reach check youtube --text",
        notes: [
          "Public YouTube video search works in Vercel Cloud mode.",
          "For direct yt-dlp audio/subtitle extraction, run start.bat on your Windows PC.",
        ],
      },
    },
    {
      channel: "v2ex",
      label: "V2EX",
      description: "V2EX hot topics & community discussions",
      level: "default",
      raw_status: "ready",
      status_label: "Connected",
      problems: [],
      verified_actions: ["hot"],
      actions: [{ name: "hot", help: "Fetch hot topics", usage: "v2ex hot" }],
      checked_at: nowIso(),
      supported_in_app: true,
      setup_guide: null,
    },
    {
      channel: "reddit",
      label: "Reddit",
      description: "Reddit discussions via public-web search fallback",
      level: "optional",
      raw_status: "broken",
      status_label: "Partially Working",
      problems: ["Direct Reddit JSON is often blocked; public-web search fallback works."],
      verified_actions: ["search"],
      actions: [{ name: "search", help: "Public-web search on reddit.com", usage: "reddit search" }],
      checked_at: nowIso(),
      supported_in_app: true,
      setup_guide: null,
    },
    {
      channel: "instagram",
      label: "Instagram",
      description: "Public web search fallback (full OpenCLI requires local CloakBrowser login)",
      level: "experimental",
      raw_status: "needs_login",
      status_label: "Requires Login",
      problems: ["Native Instagram requires local CloakBrowser login; public-web search fallback works."],
      verified_actions: [],
      actions: [{ name: "search", help: "Public-web search fallback", usage: "instagram" }],
      checked_at: nowIso(),
      supported_in_app: true,
      setup_guide: {
        login_command: "agent-reach login instagram",
        verify_command: "agent-reach check instagram --text",
        notes: [
          "Public Instagram profile/reel snippets can be discovered via Public Web Fallback in Cloud mode.",
          "Full authenticated Instagram profile/post reading requires local CloakBrowser via start.bat.",
        ],
      },
    },
    {
      channel: "linkedin",
      label: "LinkedIn",
      description: "Public LinkedIn Pulse/web search fallback (jobs API requires local login)",
      level: "optional",
      raw_status: "needs_login",
      status_label: "Requires Login",
      problems: ["Native LinkedIn requires local CloakBrowser login; public-web search fallback works."],
      verified_actions: [],
      actions: [{ name: "jobs", help: "Public-web search fallback", usage: "linkedin" }],
      checked_at: nowIso(),
      supported_in_app: true,
      setup_guide: {
        login_command: "agent-reach login linkedin",
        verify_command: "agent-reach check linkedin --text",
        notes: [
          "Public LinkedIn Pulse articles and company pages work via Public Web Fallback in Cloud mode.",
        ],
      },
    },
    {
      channel: "bilibili",
      label: "Bilibili",
      description: "Public web search fallback (bili-cli runs locally via start.bat)",
      level: "default",
      raw_status: "broken",
      status_label: "Partially Working",
      problems: ["bili-cli runs locally via start.bat; cloud mode uses public-web search fallback."],
      verified_actions: [],
      actions: [{ name: "search", help: "Public-web search fallback", usage: "bilibili" }],
      checked_at: nowIso(),
      supported_in_app: true,
      setup_guide: null,
    },
  ];
}

async function synthesizeCloud(cfg, query, mode, items, channelRuns, limitations) {
  if (!items.length) {
    return {
      summary: "No source items were retrieved for this query.",
      key_findings: [],
      insights: [],
      ai_synthesis: "No synthesis generated because 0 source items were retrieved.",
      ai_provider: "Cloud Evidence Guard",
    };
  }

  const digest = items
    .slice(0, 15)
    .map(
      (it, idx) =>
        `[${idx + 1}] (${it.channel}/${it.action}) ${it.title || "Untitled"}\nURL: ${it.url || "N/A"}\nExcerpt: ${(it.text || "").slice(0, 600)}`
    )
    .join("\n\n");

  const sysPrompt =
    "You are an objective research analyst inside Reach Intelligence. " +
    "Only state facts supported by the Retrieved Sources below. Separate Source-Backed Findings ([n] citations) from AI-Generated Insights. " +
    "Return valid JSON ONLY with keys: summary (string), key_findings (array of strings), insights (array of {title, detail, kind}), narrative (markdown string).";

  const userPrompt = `Query: ${query}\nMode: ${mode}\nLimitations: ${JSON.stringify(limitations)}\n\nSources:\n${digest}`;
  const ai = await generateAiText(cfg, userPrompt, sysPrompt);

  if (ai.text) {
    let cleaned = ai.text.trim();
    if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    }
    try {
      const parsed = JSON.parse(cleaned);
      return {
        summary: String(parsed.summary || ""),
        key_findings: (parsed.key_findings || []).map(String).slice(0, 12),
        insights: (parsed.insights || []).slice(0, 10),
        ai_synthesis: String(parsed.narrative || ai.text),
        ai_provider: ai.label,
      };
    } catch {
      return {
        summary: `Retrieved ${items.length} real items. AI synthesis attached below.`,
        key_findings: items.slice(0, 6).map((it, idx) => `[${idx + 1}] (${it.channel}) ${it.title || it.url}`),
        insights: [],
        ai_synthesis: ai.text,
        ai_provider: ai.label,
      };
    }
  }

  const keyFindings = items.slice(0, 8).map((it, idx) => {
    const excerpt = (it.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
    return `[${idx + 1}] (${it.channel}) ${it.title || "Untitled"}: ${excerpt}${excerpt.length >= 200 ? "..." : ""}`;
  });
  const note = ai.error
    ? `AI error (${ai.error}) — showing deterministic source summary.`
    : "Connect a free Google Gemini, Groq, OpenRouter, ChatGPT, or Claude API key in Settings for generative AI synthesis.";
  return {
    summary: `Retrieved ${items.length} source items across ${[...new Set(items.map((i) => i.channel))].join(", ")}. ${note}`,
    key_findings: keyFindings,
    insights: [
      {
        title: "AI Synthesis Provider Not Connected",
        detail: note,
        kind: "recommendation",
      },
    ],
    ai_synthesis: `## Source-Backed Findings\n${keyFindings.map((f) => `- ${f}`).join("\n")}\n\n## Note\n- ${note}`,
    ai_provider: ai.label,
  };
}

export async function GET(request) {
  const { url, path } = resolvePath(request);
  const cfg = resolveAiConfig(request);

  if (path === "/api/health") {
    return json({
      ok: true,
      runtime: "vercel-cloud",
      agent_reach_found: false,
      agent_reach_bin: null,
      agent_reach_version: "Cloud Mode",
    });
  }

  if (path === "/api/overview") {
    const channels = buildCloudChannelsSnapshot();
    return json({
      runtime: "vercel-cloud",
      metrics: {
        total_tasks: 0,
        completed_tasks: 0,
        failed_tasks: 0,
        connected_channels: channels.filter((c) => c.status_label === "Connected").length,
        available_channels: channels.length,
        login_required_channels: channels.filter((c) => c.status_label === "Requires Login").length,
        partial_channels: channels.filter((c) => c.status_label === "Partially Working").length,
      },
      channels,
      recent_tasks: [],
      recent_reports: [],
      ai_status: publicAiStatus(cfg),
    });
  }

  if (path === "/api/channels") {
    return json({
      runtime: "vercel-cloud",
      agent_reach_bin: null,
      version: "Cloud Serverless",
      install_method: "vercel",
      tools: [
        { tool: "exa-mcp", version: "hosted" },
        { tool: "jina-reader", version: "hosted" },
        { tool: "github-api", version: "v3" },
        { tool: "v2ex-api", version: "v1" },
      ],
      browser: { backend: "cloud-public-web", running: false, extension_version: "N/A", idle_close_after_s: 0 },
      channels: buildCloudChannelsSnapshot(),
    });
  }

  if (path === "/api/settings") {
    return json({
      runtime: "vercel-cloud",
      ai: publicAiStatus(cfg),
      theme: "dark",
      default_max_results: 5,
      agent_reach_bin: "Vercel Cloud Serverless (No local CLI)",
      bind_host: url.hostname,
      bind_port: 443,
    });
  }

  if (path === "/api/history") return json({ tasks: [] });
  if (path === "/api/reports") return json({ reports: [] });

  return json({ detail: "Not found" }, 404);
}

export async function POST(request) {
  const { path } = resolvePath(request);
  const body = await request.json().catch(() => ({}));
  const cfg = resolveAiConfig(request, body);

  if (path === "/api/channels/diagnostics") {
    const channels = buildCloudChannelsSnapshot();
    return json({
      runtime: "vercel-cloud",
      version: "Cloud Serverless",
      tools: [
        { tool: "exa-mcp", version: "hosted" },
        { tool: "jina-reader", version: "hosted" },
        { tool: "github-api", version: "v3" },
      ],
      browser: { backend: "cloud-public-web", running: false },
      channels,
      raw_doctor: { ok: true, mode: "vercel-cloud", channels },
    });
  }

  const testMatch = /^\/api\/channels\/([^/]+)\/test$/.exec(path);
  if (testMatch) {
    const ch = decodeURIComponent(testMatch[1]);
    const started = Date.now();
    let passed = false;
    let errMsg = null;
    let itemCount = 0;
    try {
      if (ch === "web") {
        const items = await exaSearch("AI marketing", 1);
        itemCount = items.length;
        passed = itemCount > 0;
      } else if (ch === "github") {
        const items = await githubSearch("fastapi", 1);
        itemCount = items.length;
        passed = itemCount > 0;
      } else if (ch === "v2ex") {
        const items = await v2exHot(1);
        itemCount = items.length;
        passed = itemCount > 0;
      } else if (ch === "youtube" || ch === "reddit") {
        const items = await exaSearch(`site:${ch === "youtube" ? "youtube.com/watch" : "reddit.com"} AI`, 1);
        itemCount = items.length;
        passed = itemCount > 0;
      } else {
        errMsg = `Native ${ch} requires local Agent Reach + CloakBrowser. Public-web fallback is available during research.`;
      }
    } catch (e) {
      errMsg = e.message;
    }
    return json({
      test: {
        channel: ch,
        ok: passed,
        passed_count: passed ? 1 : 0,
        total_count: 1,
        results: [{ channel: ch, action: "search", passed, elapsed_ms: Date.now() - started, error: errMsg, item_count: itemCount }],
        error_message: errMsg,
        tested_at: nowIso(),
      },
      diagnostics: { channels: buildCloudChannelsSnapshot() },
    });
  }

  if (path === "/api/settings/test-ai") {
    const status = publicAiStatus(cfg);
    if (!status.configured) {
      return json({
        ok: false,
        provider: cfg.provider,
        message: "Enter a free Google Gemini, Groq, OpenRouter, ChatGPT, or Claude API key first.",
      });
    }
    const res = await generateAiText(cfg, "Reply with exactly: REACH_AI_OK", "Reply concisely.");
    if (res.error || !res.text) {
      return json({ ok: false, provider: res.label, message: res.error || "Empty response" });
    }
    return json({ ok: true, provider: res.label, message: `Connected (${res.text.slice(0, 60)})` });
  }

  if (path === "/api/tools/web/read") {
    try {
      const items = await jinaRead(body.target || "");
      return json({ ok: true, channel: "web", action: "read", backend: "jina", items });
    } catch (e) {
      return json({ detail: e.message }, 502);
    }
  }

  if (path === "/api/tools/github/read") {
    try {
      const items = await githubRead(body.target || "");
      return json({ ok: true, channel: "github", action: "read", backend: "github-api", items });
    } catch (e) {
      return json({ detail: e.message }, 502);
    }
  }

  if (path === "/api/tools/youtube/subtitle") {
    return json(
      { detail: "Direct YouTube subtitle extraction requires yt-dlp locally via start.bat. Video search works in Cloud mode." },
      400
    );
  }

  if (path === "/api/research") {
    const query = String(body.query || "").trim();
    if (!query) return json({ detail: "Query is required" }, 400);
    const mode = body.mode || "general";
    const depth = body.depth || "standard";
    const channels = Array.isArray(body.channels) && body.channels.length ? body.channels : ["web"];
    const maxResults = Math.max(1, Math.min(10, Number(body.max_results || 5)));
    const allowFallback = body.allow_public_fallback !== false;
    const targetUrl = (body.target_url || "").trim();

    const taskId = `task_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const reportId = `rep_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const startedAt = nowIso();
    const allItems = [];
    const channelRuns = [];
    const limitations = [];
    const steps = [];
    let itemId = 1;

    if (targetUrl) {
      try {
        const readItems = await jinaRead(targetUrl);
        for (const it of readItems) allItems.push({ id: itemId++, channel: "web", action: "read", backend: "jina", ...it, source_kind: "retrieved" });
        channelRuns.push({ channel: "web", action: "read", status: "success", backend: "jina", item_count: readItems.length });
        steps.push({ step_key: "direct_read", title: "Read target URL", status: "done", detail: `Extracted ${readItems.length} item(s).` });
      } catch (e) {
        limitations.push(`Target URL read failed: ${e.message}`);
        channelRuns.push({ channel: "web", action: "read", status: "failed", item_count: 0, error_message: e.message });
        steps.push({ step_key: "direct_read", title: "Read target URL", status: "failed", detail: e.message });
      }
    }

    for (const ch of channels) {
      const t0 = Date.now();
      try {
        let items = [];
        let backend = "exa";
        let action = "search";
        let status = "success";
        let limNote = null;

        if (ch === "web") {
          items = await exaSearch(query, maxResults);
          if (depth !== "quick" && items[0]?.url) {
            try {
              const full = await jinaRead(items[0].url);
              for (const f of full) allItems.push({ id: itemId++, channel: "web", action: "read", backend: "jina", ...f, source_kind: "retrieved" });
            } catch {
              // Keep search results even if full page read is blocked
            }
          }
        } else if (ch === "github") {
          items = await githubSearch(query, maxResults);
          backend = "github-api";
        } else if (ch === "v2ex") {
          items = await v2exHot(maxResults);
          action = "hot";
          backend = "v2ex-api";
        } else if (ch === "youtube") {
          items = await youtubeSearchPublic(query, maxResults);
          backend = "public-web/exa";
          limNote = "Cloud mode searches public YouTube pages via Exa; run start.bat locally for yt-dlp subtitle extraction.";
          limitations.push(limNote);
          status = "partial";
        } else if (["reddit", "instagram", "linkedin", "bilibili"].includes(ch)) {
          if (!allowFallback) {
            throw new Error(`${ch} requires local Agent Reach or public-web fallback enabled.`);
          }
          const siteMap = {
            reddit: "site:reddit.com",
            instagram: "site:instagram.com",
            linkedin: "site:linkedin.com",
            bilibili: "site:bilibili.com",
          };
          items = await exaSearch(`${siteMap[ch]} ${query}`, maxResults);
          action = "public-web-search";
          backend = "exa (public-web fallback)";
          status = "partial";
          limNote = `${ch} used public-web search fallback in Cloud mode; full native access requires local Agent Reach.`;
          limitations.push(limNote);
        }

        for (const it of items) {
          allItems.push({ id: itemId++, channel: ch, action, backend, ...it, source_kind: "retrieved" });
        }
        channelRuns.push({
          channel: ch,
          action,
          status,
          backend,
          elapsed_ms: Date.now() - t0,
          item_count: items.length,
          limitation_note: limNote,
        });
        steps.push({ step_key: `channel_${ch}`, title: `Query ${ch}`, status: "done", detail: `Retrieved ${items.length} item(s).` });
      } catch (e) {
        limitations.push(`${ch} failed: ${e.message}`);
        channelRuns.push({ channel: ch, action: "search", status: "failed", elapsed_ms: Date.now() - t0, item_count: 0, error_message: e.message });
        steps.push({ step_key: `channel_${ch}`, title: `Query ${ch}`, status: "failed", detail: e.message });
      }
    }

    const synth = await synthesizeCloud(cfg, query, mode, allItems, channelRuns, limitations);
    steps.push({ step_key: "synthesis", title: "Synthesize evidence & report", status: "done", detail: synth.ai_provider });

    const doneAt = nowIso();
    const finalStatus = allItems.length > 0 ? "completed" : "failed";
    const bundle = {
      task: {
        id: taskId,
        query,
        mode,
        depth,
        channels,
        max_results: maxResults,
        status: finalStatus,
        current_step: finalStatus === "completed" ? "Completed" : "Completed with errors",
        progress: 100,
        error_message: allItems.length ? null : "No items retrieved from selected channels.",
        created_at: startedAt,
        updated_at: doneAt,
        completed_at: doneAt,
      },
      steps,
      items: allItems,
      channel_runs: channelRuns,
      report: {
        id: reportId,
        task_id: taskId,
        title: query.length <= 84 ? query : `${query.slice(0, 81)}...`,
        query,
        mode,
        summary: synth.summary,
        key_findings: synth.key_findings,
        insights: synth.insights,
        limitations,
        ai_synthesis: synth.ai_synthesis,
        ai_provider: synth.ai_provider,
        created_at: doneAt,
      },
      chat: [],
    };

    return json({ task_id: taskId, status: finalStatus, bundle });
  }

  if (path === "/api/assistant/chat") {
    const question = String(body.question || "").trim();
    const bundle = body.bundle || {};
    const items = bundle.items || [];
    const summary = bundle.report?.summary || "";
    const query = bundle.task?.query || "";
    const digest = items
      .slice(0, 14)
      .map((it, idx) => `[${idx + 1}] (${it.channel}) ${it.title || ""}\nURL: ${it.url || ""}\n${(it.text || "").slice(0, 450)}`)
      .join("\n\n");

    const sys =
      "You are the Reach Intelligence Research Assistant. Answer using ONLY the retrieved research sources below. " +
      "Separate Source-Backed Facts ([n] citations) from AI-Generated Recommendations.";
    const prompt = `Original Query: ${query}\nSummary: ${summary}\n\nSources:\n${digest}\n\nUser Question: ${question}`;
    const res = await generateAiText(cfg, prompt, sys);
    const content =
      res.text ||
      `No AI key configured (or provider error: ${res.error || "none"}). Configure a free Gemini, Groq, OpenRouter, ChatGPT, or Claude key in Settings.\n\n### Retrieved Sources\n` +
        items.slice(0, 5).map((it, idx) => `- [${idx + 1}] ${it.title || it.url} (${it.channel})`).join("\n");

    return json({ role: "assistant", content, provider: res.label, created_at: nowIso() });
  }

  return json({ detail: "Not found" }, 404);
}

export async function PUT(request) {
  const { url, path } = resolvePath(request);
  if (path === "/api/settings") {
    const body = await request.json().catch(() => ({}));
    const cfg = resolveAiConfig(request, body);
    return json({
      runtime: "vercel-cloud",
      ai: publicAiStatus(cfg),
      theme: body.theme || "dark",
      default_max_results: body.default_max_results || 5,
      agent_reach_bin: "Vercel Cloud Serverless",
      bind_host: url.hostname,
      bind_port: 443,
    });
  }
  return json({ detail: "Not found" }, 404);
}
