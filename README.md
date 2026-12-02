# Engineer Wrapped

Your year of coding with AI agents, as an Instagram carousel and a tap-through story. It reads your local **Claude Code** and **Codex** logs and your **GitHub** pull requests, then builds:

- `carousel.html` plus `png/carousel-01.png` … at 1080×1350, ready to post
- `story.html`, a Wrapped-style story you tap through, ending in a 1080×1920 share card (`png/share-card.png`)
- `data.json` with every number

Slides: tokens per agent, when you ship (active days, streak, peak hour, busiest day), pull requests by month, the skills and MCP servers your agents used most, and your engineer type.

Nothing is uploaded. The slides show counts and names of skills and MCP servers, never prompts, file paths or project names.

## Install

Needs Node 18+. For GitHub stats, the [GitHub CLI](https://cli.github.com) signed in (`gh auth login`).

```bash
git clone https://github.com/ellenrchen/engineer-wrapped ~/.claude/skills/engineer-wrapped
```

## Run

In Claude Code, type `/engineer-wrapped`. Or without Claude:

```bash
node ~/.claude/skills/engineer-wrapped/scripts/wrapped.mjs
```

Options: `--year 2026`, `--handle @you`, `--out <folder>`, `--no-github`, `--no-ccusage`, `--no-png`, `--no-open`, `--data <data.json>` (rebuild without rescanning). Output goes to `~/engineer-wrapped/`.

PNG export uses Chrome, Chromium, Edge or Brave in headless mode if one is installed.

## Why are my Claude Code numbers only a month?

Claude Code deletes session logs after 30 days by default. Your typed prompt history survives, so active days, streaks and peak hours still cover the year, but token and tool counts only cover what's left. To keep a full year next time, add this to `~/.claude/settings.json`:

```json
{ "cleanupPeriodDays": 400 }
```

## Where the numbers come from

| Stat | Source |
|---|---|
| Tokens | [`ccusage`](https://github.com/ryoppippi/ccusage) daily reports, falling back to the raw logs |
| Prompts, active days, streak, peak hour | `~/.claude/history.jsonl`, Claude Code session logs, Codex session logs |
| Skills, MCP servers, tool calls, commits | Claude Code session logs |
| Pull requests | GitHub search (`author:`, `is:merged`, `reviewed-by:`), which includes private org repos you can see |

MIT licensed.
