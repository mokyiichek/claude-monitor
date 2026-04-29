const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PORT = 3456;
const CLAUDE_DIR = path.join(os.homedir(), ".claude");
const PROJECTS_DIR = path.join(CLAUDE_DIR, "projects");

// Claude API pricing per million tokens (USD).
// NOTE: User is on the Max plan via OAuth — these costs are INDICATIVE only,
// not actual charges. Used as a relative proxy for usage weight.
const PRICING = {
  "claude-opus-4-7": { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.5 },
  "claude-opus-4-6": { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.5 },
  "claude-opus-4-5-20250918": { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.5 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 },
  "claude-sonnet-4-5-20241022": { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 },
  "claude-haiku-4-5-20251001": { input: 0.8, output: 4, cacheWrite: 1, cacheRead: 0.08 },
};

function getModelPrice(model) {
  if (!model) return PRICING["claude-sonnet-4-6"];
  if (PRICING[model]) return PRICING[model];
  const m = model.toLowerCase();
  if (m.includes("opus")) return PRICING["claude-opus-4-7"];
  if (m.includes("haiku")) return PRICING["claude-haiku-4-5-20251001"];
  return PRICING["claude-sonnet-4-6"];
}

function getModelDisplayName(model) {
  if (!model) return "Unknown";
  const m = model.toLowerCase();
  if (m.includes("opus") && (m.includes("4.7") || m.includes("4-7"))) return "Opus 4.7";
  if (m.includes("opus") && (m.includes("4.6") || m.includes("4-6"))) return "Opus 4.6";
  if (m.includes("opus") && (m.includes("4.5") || m.includes("4-5"))) return "Opus 4.5";
  if (m.includes("sonnet") && (m.includes("4.6") || m.includes("4-6"))) return "Sonnet 4.6";
  if (m.includes("sonnet") && (m.includes("4.5") || m.includes("4-5"))) return "Sonnet 4.5";
  if (m.includes("haiku")) return "Haiku 4.5";
  if (m === "<synthetic>" || m.includes("synthetic")) return "<synthetic>";
  return model;
}

function calcCost(usage, model) {
  if (!usage) return 0;
  const p = getModelPrice(model);
  const input = (usage.input_tokens || 0) / 1e6 * p.input;
  const output = (usage.output_tokens || 0) / 1e6 * p.output;
  const cacheWrite = (usage.cache_creation_input_tokens || 0) / 1e6 * p.cacheWrite;
  const cacheRead = (usage.cache_read_input_tokens || 0) / 1e6 * p.cacheRead;
  return input + output + cacheWrite + cacheRead;
}

function classifyActivity(msg) {
  if (!msg || !msg.content) return "Conversation";
  const contents = Array.isArray(msg.content) ? msg.content : [];
  const toolNames = contents.filter(c => c.type === "tool_use").map(c => c.name);
  if (toolNames.length === 0) {
    const hasText = contents.some(c => c.type === "text" && c.text && c.text.length > 0);
    const hasThinking = contents.some(c => c.type === "thinking");
    if (hasThinking && !hasText) return "Planning";
    return "Conversation";
  }
  if (toolNames.some(n => ["Edit", "Write", "NotebookEdit"].includes(n))) return "Coding";
  if (toolNames.some(n => ["Bash"].includes(n))) return "Execution";
  if (toolNames.some(n => ["Read", "Glob", "Grep"].includes(n))) return "Exploration";
  if (toolNames.some(n => ["Agent"].includes(n))) return "Delegation";
  if (toolNames.some(n => ["TaskCreate", "TaskUpdate", "TaskGet"].includes(n))) return "Task Mgmt";
  if (toolNames.some(n => n.startsWith("mcp__"))) return "MCP";
  if (toolNames.some(n => ["WebSearch", "WebFetch"].includes(n))) return "Research";
  if (toolNames.some(n => ["Skill"].includes(n))) return "Skills";
  return "Other";
}

function parseAllSessions(range) {
  const now = new Date();
  let startDate;
  if (range === "today") {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else if (range === "week") {
    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const stats = {
    totalCost: 0,
    totalCalls: 0,
    sessions: new Set(),
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalCacheWriteTokens: 0,
    totalCacheReadTokens: 0,
    cacheHits: 0,
    cacheAttempts: 0,
    daily: {},
    byProject: {},
    byModel: {},
    byActivity: {},
    coreTools: {},
    mcpServers: {},
  };

  let projectDirs;
  try {
    projectDirs = fs.readdirSync(PROJECTS_DIR);
  } catch {
    return stats;
  }

  for (const projName of projectDirs) {
    const projPath = path.join(PROJECTS_DIR, projName);
    if (!fs.statSync(projPath).isDirectory()) continue;

    let files;
    try {
      files = fs.readdirSync(projPath).filter(f => f.endsWith(".jsonl"));
    } catch {
      continue;
    }

    for (const file of files) {
      const filePath = path.join(projPath, file);
      let data;
      try {
        data = fs.readFileSync(filePath, "utf8");
      } catch {
        continue;
      }

      const lines = data.split("\n").filter(Boolean);
      let sessionInRange = false;
      const sessionId = file.replace(".jsonl", "");

      for (const line of lines) {
        let d;
        try {
          d = JSON.parse(line);
        } catch {
          continue;
        }

        if (!d.timestamp) continue;
        const ts = new Date(d.timestamp);
        if (ts < startDate || ts > now) continue;

        sessionInRange = true;

        if (d.type === "assistant" && d.message) {
          const msg = d.message;
          const usage = msg.usage;
          const model = msg.model;

          if (usage) {
            const cost = calcCost(usage, model);
            stats.totalCost += cost;
            stats.totalCalls++;
            stats.totalInputTokens += (usage.input_tokens || 0);
            stats.totalOutputTokens += (usage.output_tokens || 0);
            stats.totalCacheWriteTokens += (usage.cache_creation_input_tokens || 0);
            stats.totalCacheReadTokens += (usage.cache_read_input_tokens || 0);

            if (usage.cache_read_input_tokens > 0 || usage.cache_creation_input_tokens > 0) {
              stats.cacheAttempts++;
              if (usage.cache_read_input_tokens > 0) stats.cacheHits++;
            }

            // Daily
            const day = ts.toISOString().slice(0, 10);
            if (!stats.daily[day]) stats.daily[day] = { cost: 0, calls: 0 };
            stats.daily[day].cost += cost;
            stats.daily[day].calls++;

            // By Project
            const displayProject = projName.replace(/^C--/, "").replace(/--/g, "/");
            if (!stats.byProject[displayProject]) stats.byProject[displayProject] = { cost: 0, sessions: new Set() };
            stats.byProject[displayProject].cost += cost;
            stats.byProject[displayProject].sessions.add(sessionId);

            // By Model
            const modelName = getModelDisplayName(model);
            if (!stats.byModel[modelName]) stats.byModel[modelName] = { cost: 0, calls: 0 };
            stats.byModel[modelName].cost += cost;
            stats.byModel[modelName].calls++;

            // By Activity
            const activity = classifyActivity(msg);
            if (!stats.byActivity[activity]) stats.byActivity[activity] = { cost: 0, turns: 0 };
            stats.byActivity[activity].cost += cost;
            stats.byActivity[activity].turns++;

            // Core Tools & MCP
            const contents = Array.isArray(msg.content) ? msg.content : [];
            for (const c of contents) {
              if (c.type === "tool_use" && c.name) {
                if (c.name.startsWith("mcp__")) {
                  const parts = c.name.split("__");
                  const serverName = parts.length > 2 ? parts.slice(1, -1).join("/") : c.name;
                  stats.mcpServers[serverName] = (stats.mcpServers[serverName] || 0) + 1;
                } else {
                  stats.coreTools[c.name] = (stats.coreTools[c.name] || 0) + 1;
                }
              }
            }
          }

          stats.sessions.add(sessionId);
        }
      }
    }
  }

  // Convert sets to counts for JSON serialization
  const result = {
    ...stats,
    sessions: stats.sessions.size,
    cacheHitRate: stats.cacheAttempts > 0 ? Math.round((stats.cacheHits / stats.cacheAttempts) * 100) : 0,
    byProject: Object.fromEntries(
      Object.entries(stats.byProject).map(([k, v]) => [k, { cost: v.cost, sessions: v.sessions.size }])
    ),
  };
  return result;
}

function parseWindow(hoursBack) {
  const now = new Date();
  const startDate = new Date(now.getTime() - hoursBack * 60 * 60 * 1000);

  const stats = {
    cost: 0, calls: 0,
    inputTokens: 0, outputTokens: 0,
    cacheWriteTokens: 0, cacheReadTokens: 0,
    firstTs: null, lastTs: null,
    windowStart: startDate.toISOString(),
    windowEnd: now.toISOString(),
  };

  let projectDirs;
  try { projectDirs = fs.readdirSync(PROJECTS_DIR); }
  catch { return stats; }

  for (const projName of projectDirs) {
    const projPath = path.join(PROJECTS_DIR, projName);
    if (!fs.statSync(projPath).isDirectory()) continue;
    let files;
    try { files = fs.readdirSync(projPath).filter(f => f.endsWith(".jsonl")); }
    catch { continue; }

    for (const file of files) {
      const filePath = path.join(projPath, file);
      // Skip files whose mtime is before the window — quick rejection.
      try {
        const st = fs.statSync(filePath);
        if (st.mtime < startDate) continue;
      } catch { continue; }

      let data;
      try { data = fs.readFileSync(filePath, "utf8"); }
      catch { continue; }

      for (const line of data.split("\n")) {
        if (!line) continue;
        let d;
        try { d = JSON.parse(line); } catch { continue; }
        if (!d.timestamp) continue;
        const ts = new Date(d.timestamp);
        if (ts < startDate || ts > now) continue;
        if (d.type !== "assistant" || !d.message) continue;
        const usage = d.message.usage;
        if (!usage) continue;

        stats.cost += calcCost(usage, d.message.model);
        stats.calls++;
        stats.inputTokens += (usage.input_tokens || 0);
        stats.outputTokens += (usage.output_tokens || 0);
        stats.cacheWriteTokens += (usage.cache_creation_input_tokens || 0);
        stats.cacheReadTokens += (usage.cache_read_input_tokens || 0);
        if (!stats.firstTs || ts < new Date(stats.firstTs)) stats.firstTs = ts.toISOString();
        if (!stats.lastTs || ts > new Date(stats.lastTs)) stats.lastTs = ts.toISOString();
      }
    }
  }
  return stats;
}

function handleAPI(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/api/stats") {
    const range = url.searchParams.get("range") || "week";
    const data = parseAllSessions(range);
    data.window5h = parseWindow(5);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
    return true;
  }
  if (url.pathname === "/api/window") {
    const hours = parseFloat(url.searchParams.get("hours") || "5");
    const data = parseWindow(hours);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
    return true;
  }
  return false;
}

const server = http.createServer((req, res) => {
  if (handleAPI(req, res)) return;
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end(html);
});

server.listen(PORT, () => {
  console.log(`Claude Monitor running at http://localhost:${PORT}`);
});
