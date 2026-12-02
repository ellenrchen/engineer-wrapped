// Reads local Claude Code + Codex logs and GitHub PR counts into one summary object.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

const pad = (n) => String(n).padStart(2, '0');
const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const add = (obj, key, n = 1) => { obj[key] = (obj[key] || 0) + n; };

function listFiles(dir, ext, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(p, ext, out);
    else if (e.name.endsWith(ext)) out.push(p);
  }
  return out;
}

async function eachJsonLine(file, fn) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    fn(d);
  }
}

function newActivity() {
  return { promptsByDay: {}, hours: Array(24).fill(0), weekdays: Array(7).fill(0) };
}

function notePrompt(act, date) {
  add(act.promptsByDay, localDay(date));
  act.hours[date.getHours()]++;
  act.weekdays[date.getDay()]++;
}

async function collectClaude(year) {
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const inYear = (d) => d.getFullYear() === year;
  const res = {
    found: fs.existsSync(dir), tokensByDay: {}, tokensByModel: {}, outputTokens: 0,
    tools: {}, mcp: {}, skills: {}, subagents: 0, commits: 0, pushes: 0, prsCreated: 0,
    sessions: 0, historyPrompts: newActivity(), sessionPrompts: newActivity(), activityDays: new Set(),
  };
  if (!res.found) return res;

  // Typed prompt history: survives the 30-day session cleanup, so it reaches furthest back.
  const hist = path.join(dir, 'history.jsonl');
  if (fs.existsSync(hist)) {
    await eachJsonLine(hist, (d) => {
      if (!d.timestamp) return;
      const t = new Date(d.timestamp);
      if (inYear(t)) notePrompt(res.historyPrompts, t);
    });
  }

  // /stats cache: daily activity even for days whose session files were deleted.
  try {
    const cache = JSON.parse(fs.readFileSync(path.join(dir, 'stats-cache.json'), 'utf8'));
    for (const a of cache.dailyActivity || []) {
      if (a.date?.startsWith(String(year)) && a.messageCount > 0) res.activityDays.add(a.date);
    }
  } catch { /* optional */ }

  const seen = new Set();
  for (const file of listFiles(path.join(dir, 'projects'), '.jsonl')) {
    let touched = false;
    await eachJsonLine(file, (d) => {
      if (!d.timestamp) return;
      const t = new Date(d.timestamp);
      if (!inYear(t)) return;
      touched = true;
      const m = d.message;
      if (d.type === 'user' && typeof m?.content === 'string' && !d.isMeta && !d.isSidechain && !m.content.startsWith('<')) {
        notePrompt(res.sessionPrompts, t);
      }
      if (d.type !== 'assistant' || !m) return;
      const u = m.usage;
      const key = `${m.id}:${d.requestId}`;
      if (u && !seen.has(key)) {
        seen.add(key);
        const total = (u.input_tokens || 0) + (u.output_tokens || 0)
          + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
        add(res.tokensByDay, localDay(t), total);
        if (m.model && !m.model.startsWith('<')) add(res.tokensByModel, m.model, total);
        res.outputTokens += u.output_tokens || 0;
      }
      for (const c of Array.isArray(m.content) ? m.content : []) {
        if (c.type !== 'tool_use') continue;
        const name = c.name || '';
        if (name.startsWith('mcp__')) {
          add(res.tools, 'MCP');
          const server = name.split('__')[1];
          // App-internal servers and unnamed connector ids say nothing to a reader.
          if (!/^ccd_|^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(server)) add(res.mcp, server.replace(/_/g, ' '));
        } else add(res.tools, name);
        if (name === 'Skill' && c.input?.skill) add(res.skills, String(c.input.skill).split(':').pop());
        if (name === 'Task' || name === 'Agent') res.subagents++;
        if (name === 'Bash' && typeof c.input?.command === 'string') {
          const cmd = c.input.command;
          if (/\bgit\b[^|;&]*\bcommit\b/.test(cmd)) res.commits++;
          if (/\bgit\b[^|;&]*\bpush\b/.test(cmd)) res.pushes++;
          if (/\bgh pr create\b/.test(cmd)) res.prsCreated++;
        }
      }
    });
    if (touched) res.sessions++;
  }
  return res;
}

async function collectCodex(year) {
  const dir = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const res = {
    found: fs.existsSync(dir), tokensByDay: {}, tokensByModel: {}, outputTokens: 0,
    tools: {}, webSearches: 0, sessions: 0, turns: newActivity(),
  };
  if (!res.found) return res;
  const files = [...listFiles(path.join(dir, 'sessions'), '.jsonl'), ...listFiles(path.join(dir, 'archived_sessions'), '.jsonl')];
  const seenNames = new Set();
  const seenEvents = new Set();
  for (const file of files) {
    const base = path.basename(file);
    if (seenNames.has(base)) continue;
    seenNames.add(base);
    let model = 'unknown', touched = false;
    await eachJsonLine(file, (d) => {
      const p = d.payload || {};
      if (d.type === 'turn_context' && p.model) model = p.model;
      if (!d.timestamp) return;
      const t = new Date(d.timestamp);
      if (p.type === 'token_count' && p.info?.last_token_usage) {
        // Forked sessions replay their parent's events, so count each usage event once.
        const key = `${d.timestamp}|${p.info.total_token_usage?.total_tokens}`;
        if (seenEvents.has(key)) return;
        seenEvents.add(key);
        if (t.getFullYear() !== year) return;
        const u = p.info.last_token_usage;
        touched = true;
        add(res.tokensByDay, localDay(t), u.total_tokens || 0);
        add(res.tokensByModel, model, u.total_tokens || 0);
        res.outputTokens += u.output_tokens || 0;
        return;
      }
      if (t.getFullYear() !== year) return;
      if (p.type === 'task_started') { touched = true; notePrompt(res.turns, t); }
      if (d.type === 'response_item' && (p.type === 'function_call' || p.type === 'custom_tool_call')) add(res.tools, p.name || 'tool');
      if (d.type === 'response_item' && p.type === 'web_search_call') res.webSearches++;
    });
    if (touched) res.sessions++;
  }
  return res;
}


// Token totals come from ccusage when it can run, since it handles each tool's log quirks.
function ccusageDaily(kind, year) {
  try {
    const raw = execFileSync('npx', ['-y', 'ccusage@latest', kind, 'daily', '--since', `${year}0101`, '--json'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 300000, maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, CCUSAGE_TELEMETRY_DISABLED: '1' },
    });
    const rows = [];
    const walk = (o) => {
      if (Array.isArray(o)) o.forEach(walk);
      else if (o && typeof o === 'object') {
        if (typeof o.date === 'string' && typeof o.totalTokens === 'number') rows.push(o);
        else Object.values(o).forEach(walk);
      }
    };
    walk(JSON.parse(raw));
    const out = { tokensByDay: {}, tokensByModel: {}, outputTokens: 0 };
    for (const r of rows) {
      const day = r.date.slice(0, 10);
      if (!day.startsWith(String(year))) continue;
      add(out.tokensByDay, day, r.totalTokens);
      out.outputTokens += r.outputTokens || 0;
      const models = Array.isArray(r.modelBreakdowns) ? r.modelBreakdowns.map((b) => [b.modelName, b]) : Object.entries(r.models || {});
      for (const [name, b] of models) {
        const t = b.totalTokens ?? ((b.inputTokens || 0) + (b.outputTokens || 0) + (b.cacheCreationTokens || 0) + (b.cacheReadTokens || 0));
        add(out.tokensByModel, name, t);
      }
    }
    return rows.length ? out : null;
  } catch {
    return null;
  }
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function collectGitHub(year, skip) {
  if (skip) return { found: false, reason: 'skipped' };
  let login;
  try { login = gh(['api', 'user', '--jq', '.login']).trim(); } catch {
    return { found: false, reason: 'gh is not installed or not signed in (run: gh auth login)' };
  }
  const monthly = [];
  for (let m = 1; m <= 12; m++) {
    const last = new Date(year, m, 0).getDate();
    const range = `${year}-${pad(m)}-01..${year}-${pad(m)}-${pad(last)}`;
    const qs = {
      opened: `author:${login} type:pr created:${range}`,
      merged: `author:${login} type:pr is:merged created:${range}`,
      reviewed: `reviewed-by:${login} -author:${login} type:pr created:${range}`,
    };
    const query = 'query{' + Object.entries(qs)
      .map(([k, q]) => `${k}:search(query:${JSON.stringify(q)},type:ISSUE){issueCount}`).join(' ') + '}';
    try {
      const d = JSON.parse(gh(['api', 'graphql', '-f', `query=${query}`])).data;
      monthly.push({ month: m, opened: d.opened.issueCount, merged: d.merged.issueCount, reviewed: d.reviewed.issueCount });
    } catch {
      return { found: false, reason: 'GitHub search failed, likely a rate limit. Try again in a few minutes.' };
    }
    await sleep(2000);
  }
  let commits = null;
  try {
    commits = Number(gh(['api', '-X', 'GET', 'search/commits', '-f', `q=author:${login} committer-date:${year}-01-01..${year}-12-31`, '--jq', '.total_count']).trim());
  } catch { /* commit search is optional */ }
  const sum = (k) => monthly.reduce((a, r) => a + r[k], 0);
  return { found: true, login, monthly, opened: sum('opened'), merged: sum('merged'), reviewed: sum('reviewed'), commits };
}

// ---------- summarizing ----------

const top = (obj, n = 5) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }));
const sumVals = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);

function longestStreak(days) {
  const sorted = [...days].sort();
  let best = 0, cur = 0, prev = null, end = null;
  for (const d of sorted) {
    cur = prev && (new Date(d) - new Date(prev)) / 864e5 === 1 ? cur + 1 : 1;
    if (cur > best) { best = cur; end = d; }
    prev = d;
  }
  return { days: best, end };
}

function maxEntry(obj) {
  const [k, v] = Object.entries(obj).sort((a, b) => b[1] - a[1])[0] || [];
  return k ? { key: k, value: v } : null;
}

function mergePrompts(a, b) {
  // History and session logs overlap; take the larger count per day so nothing is counted twice.
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = Math.max(a[k] || 0, b[k] || 0);
  return out;
}

function hourLabel(h) {
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
}

function pickPersonality(s) {
  const nightShare = s.hours.reduce((a, n, h) => a + (h >= 21 || h < 4 ? n : 0), 0) / Math.max(1, sumVals(s.hours));
  const earlyShare = s.hours.reduce((a, n, h) => a + (h >= 5 && h < 9 ? n : 0), 0) / Math.max(1, sumVals(s.hours));
  const both = s.claudeTokens > 0 && s.codexTokens > 0
    && Math.min(s.claudeTokens, s.codexTokens) / Math.max(s.claudeTokens, s.codexTokens) > 0.15;
  const candidates = [
    { key: 'shipper', name: 'The Shipper', tagline: 'If it is not merged, it did not happen.', score: s.prsMerged / Math.max(1, s.activeDays) / 4 },
    { key: 'reviewer', name: 'The Gatekeeper', tagline: 'Nothing ships without your eyes on it.', score: s.prsReviewed / Math.max(1, s.prsOpened) },
    { key: 'wrangler', name: 'The Agent Wrangler', tagline: 'Two agents, one keyboard, zero idle time.', score: both ? 0.9 : 0 },
    { key: 'toolsmith', name: 'The Toolsmith', tagline: 'You build the tools that build the code.', score: s.skillCount / 15 },
    { key: 'delegator', name: 'The Delegator', tagline: 'Why do one thing when five subagents can?', score: s.subagents / Math.max(1, s.claudeSessions) },
    { key: 'owl', name: 'The Night Owl', tagline: 'Your best commits happen after dark.', score: nightShare * 3 },
    { key: 'bird', name: 'The Early Bird', tagline: 'Shipped before standup. Every time.', score: earlyShare * 3 },
  ].map((c) => ({ ...c, score: Math.min(1, c.score) })).sort((a, b) => b.score - a.score);
  return { ...candidates[0], runnerUp: candidates[1].name };
}

export async function collect({ year, handle, skipGithub = false, useCcusage = true, log = () => {} }) {
  log('Reading Claude Code history…');
  const claude = await collectClaude(year);
  log('Reading Codex history…');
  const codex = await collectCodex(year);
  const tokenSource = { claude: 'logs', codex: 'logs' };
  if (useCcusage) {
    log('Counting tokens with ccusage…');
    for (const [kind, res] of [['claude', claude], ['codex', codex]]) {
      if (!res.found) continue;
      const c = ccusageDaily(kind, year);
      if (c) { Object.assign(res, c); tokenSource[kind] = 'ccusage'; }
    }
  }
  log('Counting GitHub pull requests…');
  const github = await collectGitHub(year, skipGithub);

  const claudePrompts = mergePrompts(claude.historyPrompts.promptsByDay, claude.sessionPrompts.promptsByDay);
  const allDays = new Set([
    ...Object.keys(claudePrompts), ...claude.activityDays,
    ...Object.keys(codex.turns.promptsByDay), ...Object.keys(codex.tokensByDay),
  ]);
  const promptsByDay = { ...claudePrompts };
  for (const [d, n] of Object.entries(codex.turns.promptsByDay)) add(promptsByDay, d, n);
  // Clock and weekday use whichever Claude source saw more prompts, plus Codex turns.
  const claudeClock = sumVals(claude.historyPrompts.promptsByDay) >= sumVals(claude.sessionPrompts.promptsByDay)
    ? claude.historyPrompts : claude.sessionPrompts;
  const hours = claudeClock.hours.map((n, h) => n + codex.turns.hours[h]);
  const weekdays = claudeClock.weekdays.map((n, i) => n + codex.turns.weekdays[i]);
  const peakHour = hours.indexOf(Math.max(...hours));
  const streak = longestStreak(allDays);
  const biggest = maxEntry(promptsByDay);

  const claudeTokenDays = Object.keys(claude.tokensByDay).sort();
  const claudeTokens = sumVals(claude.tokensByDay);
  const codexTokens = sumVals(codex.tokensByDay);
  const last30Start = localDay(new Date(Date.now() - 29 * 864e5));
  const inLast30 = (obj) => Object.entries(obj).filter(([d]) => d >= last30Start).reduce((a, [, v]) => a + v, 0);
  const codexByMonth = {};
  for (const [d, v] of Object.entries(codex.tokensByDay)) add(codexByMonth, d.slice(0, 7), v);
  const busiestPrMonth = github.found ? [...github.monthly].sort((a, b) => b.opened - a.opened)[0] : null;

  const summary = {
    version: 1,
    tokenSource,
    year,
    handle,
    generatedAt: new Date().toISOString(),
    range: { first: [...allDays].sort()[0] || null, last: [...allDays].sort().at(-1) || null },
    activity: {
      activeDays: allDays.size,
      prompts: sumVals(claudePrompts),
      codexTurns: sumVals(codex.turns.promptsByDay),
      streak,
      biggestDay: biggest ? { date: biggest.key, prompts: biggest.value } : null,
      peakHour, peakLabel: hourLabel(peakHour), hours, weekdays,
      heat: promptsByDay,
    },
    claude: {
      found: claude.found,
      tokens: claudeTokens,
      outputTokens: claude.outputTokens,
      last30Tokens: inLast30(claude.tokensByDay),
      tokenCoverageStart: claudeTokenDays[0] || null,
      // Claude Code deletes session logs after 30 days unless cleanupPeriodDays is raised.
      tokensPartial: claudeTokenDays.length > 0 && claudeTokenDays[0] > `${year}-01-31`
        && Object.keys(claudePrompts).sort()[0] < claudeTokenDays[0],
      sessions: claude.sessions,
      topModels: top(claude.tokensByModel, 3),
      toolCalls: sumVals(claude.tools),
      topTools: top(claude.tools, 5),
      topMcp: top(claude.mcp, 5),
      topSkills: top(claude.skills, 5),
      skillsUsed: Object.keys(claude.skills).length,
      subagents: claude.subagents,
      commits: claude.commits,
      pushes: claude.pushes,
      prsCreated: claude.prsCreated,
    },
    codex: {
      found: codex.found && codexTokens > 0,
      tokens: codexTokens,
      outputTokens: codex.outputTokens,
      last30Tokens: inLast30(codex.tokensByDay),
      sessions: codex.sessions,
      topModels: top(codex.tokensByModel, 3),
      busiestMonth: maxEntry(codexByMonth),
      firstDay: Object.keys(codex.tokensByDay).sort()[0] || null,
      toolCalls: sumVals(codex.tools),
      webSearches: codex.webSearches,
    },
    github: github.found ? { ...github, busiestMonth: busiestPrMonth } : github,
  };
  summary.personality = pickPersonality({
    hours, activeDays: allDays.size, claudeTokens, codexTokens,
    prsMerged: github.merged || 0, prsOpened: github.opened || 0, prsReviewed: github.reviewed || 0,
    skillCount: Object.keys(claude.skills).length, subagents: claude.subagents, claudeSessions: claude.sessions,
  });
  return summary;
}
