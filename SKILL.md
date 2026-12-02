---
name: engineer-wrapped
description: Use when someone says "engineer wrapped", "/engineer-wrapped", "my engineer wrapped", or asks for a Spotify Wrapped style recap of their year coding with AI agents across Claude Code, Codex and GitHub. Reads local Claude Code and Codex logs plus GitHub pull request counts, then builds a 1080x1350 Instagram carousel, a tap-through story page, and PNGs. Nothing is uploaded.
---

# Engineer Wrapped

Builds a year-in-review from the person's own data:

- **Claude Code:** `~/.claude/history.jsonl` (prompts), `~/.claude/projects/**.jsonl` (tokens, tools, skills), `~/.claude/stats-cache.json`.
- **Codex:** `~/.codex/sessions/**.jsonl` and `~/.codex/archived_sessions`.
- **Tokens:** `npx ccusage@latest` when it runs, else the raw logs.
- **GitHub:** pull requests opened, merged and reviewed per month, via `gh` search. Search covers private org repos the person can see, which the contribution graph API often leaves out.

## Steps

1. Check `node --version` is 18 or newer. If `gh auth status` fails, tell them GitHub stats need `gh auth login` and offer to continue without them (`--no-github`).
2. Ask nothing else. Use their GitHub login as the handle unless they gave one (`--handle @name`).
3. Run, from this skill's folder:

   ```bash
   node scripts/wrapped.mjs --no-open
   ```

   Add `--year`, `--handle` or `--no-github` as needed. It takes one to three minutes; GitHub search is rate limited, so it pauses between months.
4. Read the JSON it prints. Then tell them, briefly:
   - where the story page, carousel page and PNGs are (`png/carousel-01.png` onward, plus `png/share-card.png`)
   - their engineer type and two or three headline numbers from `data.json`
   - if `claudeTokensPartial` is true: Claude Code deletes session logs after 30 days, so Claude token and tool numbers cover only the last month. Adding `"cleanupPeriodDays": 400` to `~/.claude/settings.json` keeps a full year for next time. Don't change their settings unless they ask.
   - if `github` isn't `ok`, the reason it gives.
5. Open `story.html` for them.

## Privacy

The pages and PNGs hold counts, dates, model names, skill names and MCP server names only: no prompt text, file paths or project names. `data.json` stays on their machine. Mention that skill and MCP names show on the Toolkit slide in case any are private.

## Rebuilding

To restyle without rescanning: `node scripts/wrapped.mjs --data ~/engineer-wrapped/data.json`.
