// Turns a summary object into the carousel page, the story page, and single-slide pages for PNG export.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function fmt(n) {
  if (n == null) return '–';
  const abs = Math.abs(n);
  const short = (v, unit) => `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)}${unit}`;
  if (abs >= 1e9) return short(n / 1e9, 'B');
  if (abs >= 1e6) return short(n / 1e6, 'M');
  if (abs >= 1e4) return short(n / 1e3, 'K');
  return Math.round(n).toLocaleString('en-US');
}

const day = (iso) => {
  if (!iso) return '–';
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
};

const prettyModel = (name) => String(name)
  .replace(/^claude-/, '')
  .replace(/-\d{8}$/, '')
  .replace(/^(opus|sonnet|haiku|fable)-(\d+)-(\d+)$/, (_, f, a, b) => `${f[0].toUpperCase()}${f.slice(1)} ${a}.${b}`)
  .replace(/^(opus|sonnet|haiku|fable)-(\d+)$/, (_, f, a) => `${f[0].toUpperCase()}${f.slice(1)} ${a}`);

const C = {
  bg: '#0E0F13', panel: '#181A20', line: '#2A2D35', text: '#F4F4F0', soft: '#C9CBD1', muted: '#A3A6AE',
  lime: '#C6F432', orange: '#FF8A5B', blue: '#7CC4FF',
};

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
  + '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400;600&display=swap">';

const BASE_CSS = `
*{box-sizing:border-box}
body{margin:0;background:#2D1B69;color:#FFF7E8;font-family:'Space Grotesk',Inter,system-ui,sans-serif}
.slide{position:relative;width:1080px;padding:80px;background:var(--bg);color:var(--fg);display:flex;flex-direction:column;gap:48px;overflow:hidden}
.slide>*{position:relative;z-index:1}
.slide>.deco{position:absolute;z-index:0;border-radius:50%;pointer-events:none}
.deco.ring{background:none;border:56px solid}
.t-violet{--bg:#2D1B69;--fg:#FFF7E8;--soft:#E9E2FF;--muted:#C9BCF5;--accent:#C6F432;--accent2:#FF7AC6;--panel:rgba(255,255,255,.1);--line:rgba(255,255,255,.3)}
.t-orange{--bg:#FF5E3A;--fg:#1B0B06;--soft:#2E1209;--muted:#4A1C0E;--accent:#1B0B06;--accent2:#2D1B69;--panel:rgba(0,0,0,.12);--line:rgba(0,0,0,.3)}
.t-teal{--bg:#0CA678;--fg:#03170F;--soft:#06281B;--muted:#0A3A27;--accent:#03170F;--accent2:#2D1B69;--panel:rgba(0,0,0,.12);--line:rgba(0,0,0,.3)}
.t-pink{--bg:#FF7AC6;--fg:#22071A;--soft:#35102A;--muted:#4E1A3E;--accent:#2D1B69;--accent2:#22071A;--panel:rgba(0,0,0,.1);--line:rgba(34,7,26,.35)}
.t-cobalt{--bg:#1B2CC1;--fg:#FFFFFF;--soft:#E3E6FF;--muted:#C5CBFF;--accent:#C6F432;--accent2:#FF7AC6;--panel:rgba(255,255,255,.12);--line:rgba(255,255,255,.3)}
.t-lime{--bg:#C6F432;--fg:#151A03;--soft:#202805;--muted:#2F3A08;--accent:#2D1B69;--accent2:#151A03;--panel:rgba(0,0,0,.1);--line:rgba(0,0,0,.3)}
.tone-yellow,.tone-lime,.tone-pink,.tone-orange,.tone-violet{background:var(--bg);color:var(--fg)}
.tone-yellow{--bg:#FFD23F;--fg:#1B1204;--soft:#2B1E06;--muted:#4A3609;--accent:#1B1204}
.tone-lime{--bg:#C6F432;--fg:#151A03;--soft:#202805;--muted:#2F3A08;--accent:#151A03}
.tone-pink{--bg:#FF7AC6;--fg:#22071A;--soft:#35102A;--muted:#4E1A3E;--accent:#22071A}
.tone-orange{--bg:#FF5E3A;--fg:#1B0B06;--soft:#2E1209;--muted:#4A1C0E;--accent:#1B0B06}
.tone-violet{--bg:#2D1B69;--fg:#FFF7E8;--soft:#E9E2FF;--muted:#C9BCF5;--accent:#C6F432}
.mono{font-family:'JetBrains Mono',ui-monospace,monospace}
.top{display:flex;justify-content:space-between;font-size:26px;color:var(--muted)}
.tag{display:flex;gap:28px;font-size:26px;color:var(--muted)}
.h1{margin:0;font-size:176px;line-height:.92;font-weight:700;letter-spacing:-6px}
.h2{margin:0;font-size:88px;line-height:1;font-weight:700;letter-spacing:-3px}
.big{margin:0;font-weight:700;line-height:1;letter-spacing:-4px}
.p{margin:0}
.kicker{margin:0;font-size:28px}
.card{border-radius:28px;padding:44px;display:flex;flex-direction:column;gap:14px}
.card.fill{background:var(--panel)}
.card.outline{border:2px solid var(--line)}
.grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:32px}
.grow{flex-grow:1}
.foot{margin:0;font-size:22px;color:var(--muted);line-height:1.4}
.chips{display:flex;flex-wrap:wrap;gap:16px}
.chip{border-radius:999px;padding:12px 26px;font-size:30px;font-weight:700}
.chip b{color:var(--muted);font-weight:500;margin-left:10px;font-family:'JetBrains Mono',ui-monospace,monospace;font-size:26px}
.bars{display:flex;align-items:flex-end;gap:14px;height:260px}
.bar{flex:1;display:flex;flex-direction:column;align-items:center;gap:10px;height:100%;justify-content:flex-end}
.bar i{display:block;width:100%;border-radius:10px 10px 4px 4px;background:var(--line)}
.bar i.hi{background:var(--accent)}
.bar span{font-size:20px;color:var(--muted)}
`;

const DECOR = {
  't-violet': '<i class="deco" style="width:520px;height:520px;right:-200px;top:-230px;background:var(--accent2)"></i>',
  't-orange': '<i class="deco" style="width:500px;height:500px;right:-200px;top:-230px;background:#FFD23F"></i>',
  't-teal': '<i class="deco ring" style="width:520px;height:520px;right:-220px;top:-260px;border-color:#FFD23F"></i>',
  't-pink': '<i class="deco" style="width:500px;height:500px;right:-200px;top:-230px;background:#FF5E3A"></i>',
  't-cobalt': '<i class="deco ring" style="width:520px;height:520px;right:-220px;top:-260px;border-color:#FF7AC6"></i>',
  't-lime': '<i class="deco" style="width:520px;height:520px;right:-200px;top:-230px;background:#FF7AC6"></i>',
};

function top(n, total, handle) {
  return `<div class="tag mono"><span>${pad2(n)} / ${pad2(total)}</span><span>${esc(handle)}</span></div>`;
}
const pad2 = (n) => String(n).padStart(2, '0');

// ---------- slides ----------

function coverSlide(d, h, i, n) {
  return `<div class="slide t-violet" style="height:${h}px;justify-content:space-between">${DECOR['t-violet'] || ''}
${top(i, n, d.handle)}
<div style="display:flex;flex-direction:column;gap:32px">
<p class="p mono" style="font-size:30px;color:var(--accent)">$ wrapped --year ${d.year}</p>
<h1 class="h1">${d.year}<br>Engineer<br>Wrapped</h1>
<p class="p" style="font-size:40px;line-height:1.3;color:var(--soft);max-width:820px">A year of shipping with AI agents, pulled from my real ${esc(sources(d))} data.</p>
</div>
<div class="top mono" style="align-items:flex-end"><span>${day(d.range.first)} – ${day(d.range.last)}, ${d.year}</span><span style="color:var(--accent)">swipe →</span></div>
</div>`;
}

function sources(d) {
  const s = [];
  if (d.claude.found && d.claude.tokens) s.push('Claude Code');
  if (d.codex.found) s.push('Codex');
  if (d.github.found) s.push('GitHub');
  if (s.length <= 1) return s[0] || 'local';
  return `${s.slice(0, -1).join(', ')} and ${s.at(-1)}`;
}

function agentsSlide(d, h, i, n) {
  const cards = [];
  if (d.codex.found) {
    cards.push(`<div class="card tone-yellow">
<p class="kicker mono" style="color:var(--accent)">Codex · since ${day(d.codex.firstDay)}</p>
<p class="big" style="font-size:120px">${fmt(d.codex.tokens)}</p>
<p class="p" style="font-size:34px;color:var(--soft)">tokens across ${fmt(d.codex.sessions)} sessions</p>
<p class="kicker mono">${fmt(d.codex.outputTokens)} tokens of output</p>
</div>`);
  }
  if (d.claude.found && d.claude.tokens) {
    const partial = d.claude.tokensPartial;
    const vs = d.codex.found ? ` · Codex: ${fmt(d.codex.last30Tokens)}` : '';
    cards.push(`<div class="card tone-violet">
<p class="kicker mono" style="color:var(--accent)">Claude Code · ${partial ? 'last 30 days' : `since ${day(d.claude.tokenCoverageStart)}`}</p>
<p class="big" style="font-size:120px">${fmt(partial ? d.claude.last30Tokens : d.claude.tokens)}</p>
<p class="p" style="font-size:34px;color:var(--soft)">tokens${partial ? ` in 30 days${vs}` : ` across ${fmt(d.claude.sessions)} sessions`}</p>
<p class="kicker mono">${fmt(d.claude.outputTokens)} tokens of output${partial ? ' logged' : ''}</p>
</div>`);
  }
  const notes = ['source: local logs via ccusage'];
  if (d.claude.tokensPartial) notes.push('Claude Code deletes logs after 30 days, so its token count only covers the last month');
  return `<div class="slide t-orange" style="height:${h}px">${DECOR['t-orange'] || ''}
${top(i, n, d.handle)}
<h2 class="h2">My agents did<br>a lot of reading.</h2>
<div style="display:flex;flex-direction:column;gap:32px" class="grow">${cards.join('')}</div>
<p class="foot mono">${esc(notes.join(' · '))}</p>
</div>`;
}

function rhythmSlide(d, h, i, n) {
  const a = d.activity;
  const tile = (tone, label, value, sub, color = 'var(--fg)', size = 88) => `<div class="card ${tone}" style="justify-content:space-between;gap:16px;padding:40px">
<p class="kicker mono" style="font-size:26px;color:var(--muted)">${label}</p>
<div style="display:flex;flex-direction:column;gap:12px">
<p class="big" style="font-size:${size}px;color:${color};letter-spacing:-2px">${value}</p>
<p class="p" style="font-size:28px;color:var(--soft)">${sub}</p>
</div></div>`;
  return `<div class="slide t-teal" style="height:${h}px">${DECOR['t-teal'] || ''}
${top(i, n, d.handle)}
<h2 class="h2">When the<br>shipping happened.</h2>
<div class="grid2 grow">
${tile('tone-lime', 'active days', fmt(a.activeDays), `${day(d.range.first)} – ${day(d.range.last)}`)}
${tile('tone-pink', 'longest streak', `${a.streak.days} days`, `in a row, ending ${day(a.streak.end)}`)}
${tile('tone-yellow', 'peak hour', a.peakLabel, 'when most of my prompts land')}
${tile('tone-violet', 'busiest day', day(a.biggestDay?.date), `${fmt(a.biggestDay?.prompts)} prompts and agent turns`)}
</div>
<p class="foot mono">source: Claude Code prompt history${d.codex.found ? ' and Codex turns' : ''}, local time</p>
</div>`;
}

function githubSlide(d, h, i, n) {
  const g = d.github;
  const max = Math.max(1, ...g.monthly.map((m) => m.opened));
  const busiest = g.busiestMonth;
  const bars = g.monthly.map((m) => `<div class="bar"><i class="${m.month === busiest?.month ? 'hi' : ''}" style="height:${Math.max(2, (m.opened / max) * 210)}px"></i><span class="mono">${MONTHS[m.month - 1][0]}</span></div>`).join('');
  const stat = (v, label) => `<div style="border-top:2px solid var(--line);padding-top:28px;display:flex;flex-direction:column;gap:12px">
<p class="big" style="font-size:72px;letter-spacing:-2px">${fmt(v)}</p><p class="p mono" style="font-size:26px;color:var(--muted)">${label}</p></div>`;
  return `<div class="slide t-pink" style="height:${h}px">${DECOR['t-pink'] || ''}
${top(i, n, d.handle)}
<div style="display:flex;flex-direction:column;gap:16px">
<p class="kicker mono" style="color:var(--accent)">pull requests opened in ${d.year}</p>
<p class="big" style="font-size:184px;letter-spacing:-7px;line-height:.95">${fmt(g.opened)}</p>
</div>
<div class="card tone-violet" style="gap:28px">
<p class="p mono" style="font-size:26px;color:var(--muted)">busiest month: <span style="color:var(--accent)">${busiest ? MONTH_NAMES[busiest.month - 1] : '–'}</span>${busiest ? ` · ${fmt(busiest.opened)} opened` : ''}</p>
<div class="bars">${bars}</div>
</div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;align-content:end" class="grow">
${stat(g.merged, 'merged')}${stat(g.reviewed, 'reviewed')}${stat(g.commits, 'commits')}
</div>
<p class="foot mono">source: GitHub search for ${esc(g.login)}, Jan 1 – Dec 31, ${d.year}</p>
</div>`;
}

function toolkitSlide(d, h, i, n) {
  const c = d.claude;
  const chips = (list, tone) => list.slice(0, 4).map((x) => `<span class="chip ${tone}">${esc(x.name.replace(/^claude[ _]ai[ _]/i, ''))}<b>${fmt(x.count)}</b></span>`).join('');
  const block = (label, list, color, tone) => list.length ? `<div style="display:flex;flex-direction:column;gap:20px">
<p class="kicker mono" style="color:${color}">${label}</p><div class="chips">${chips(list, tone)}</div></div>` : '';
  const shellShare = c.toolCalls ? Math.round(((c.topTools.find((t) => t.name === 'Bash')?.count || 0) / c.toolCalls) * 100) : 0;
  return `<div class="slide t-cobalt" style="height:${h}px">${DECOR['t-cobalt'] || ''}
${top(i, n, d.handle)}
<h2 class="h2">What my agents<br>actually did.</h2>
${block('most-used skills', c.topSkills, 'var(--accent)', 'tone-lime')}
${block('most-used MCP servers', c.topMcp, 'var(--accent2)', 'tone-pink')}
<div class="grid2 grow">
<div class="card tone-yellow" style="justify-content:space-between"><p class="big" style="font-size:96px;letter-spacing:-3px">${fmt(c.toolCalls)}</p>
<p class="p" style="font-size:32px;line-height:1.25">Claude Code tool calls${shellShare ? `, <span style="color:var(--muted)">${shellShare}% of them shell commands</span>` : ''}</p></div>
<div class="card tone-orange" style="justify-content:space-between"><p class="big" style="font-size:96px;letter-spacing:-3px">${fmt(c.commits)}</p>
<p class="p" style="font-size:32px;line-height:1.25">git commits run by Claude Code${c.subagents ? `, <span style="color:var(--muted)">${fmt(c.subagents)} subagents spawned</span>` : ''}</p></div>
</div>
${c.tokensPartial ? '<p class="foot mono">Claude Code numbers cover its last 30 days of logs</p>' : ''}
</div>`;
}

function outroSlide(d, h, i, n, repoUrl) {
  const p = d.personality;
  const facts = [];
  if (d.activity.activeDays) facts.push(`${fmt(d.activity.activeDays)} active days`);
  if (d.github.found) facts.push(`${fmt(d.github.opened)} PRs opened`);
  const tokens = (d.claude.tokens || 0) + (d.codex.tokens || 0);
  if (tokens) facts.push(`${fmt(tokens)}${d.claude.tokensPartial ? '+' : ''} tokens of agents reading my code`);
  return `<div class="slide t-lime" style="height:${h}px;justify-content:space-between">${DECOR['t-lime'] || ''}
<div class="tag mono"><span>${pad2(i)} / ${pad2(n)}</span><span>${esc(d.handle)}</span></div>
<div style="display:flex;flex-direction:column;gap:28px">
<p class="p mono" style="font-size:30px">my ${d.year} engineer type</p>
<h2 class="p" style="font-size:136px;line-height:.95;font-weight:700;letter-spacing:-5px">${esc(p.name)}</h2>
<p class="p" style="font-size:40px;line-height:1.3;max-width:880px">${esc(p.tagline)}</p>
<p class="p" style="font-size:34px;line-height:1.35;max-width:880px;opacity:.8">${esc(facts.join(', '))}.</p>
</div>
<div style="display:flex;flex-direction:column;gap:12px">
<p class="p" style="font-size:48px;font-weight:700">Make your own →</p>
<p class="p mono" style="font-size:28px">${esc(repoUrl)}</p>
</div>
</div>`;
}

function shareCard(d, repoUrl) {
  const stats = [
    ['active days', fmt(d.activity.activeDays)],
    ['longest streak', `${d.activity.streak.days}d`],
    d.github.found ? ['PRs opened', fmt(d.github.opened)] : ['prompts', fmt(d.activity.prompts)],
    ['tokens', `${fmt((d.claude.tokens || 0) + (d.codex.tokens || 0))}${d.claude.tokensPartial ? '+' : ''}`],
  ];
  return `<div class="slide t-violet" style="height:1920px;justify-content:space-between;padding:96px">${DECOR['t-violet'] || ''}
<div class="tag mono"><span>${d.year} Engineer Wrapped</span><span>${esc(d.handle)}</span></div>
<div style="display:flex;flex-direction:column;gap:28px">
<p class="p mono" style="font-size:32px;color:var(--accent)">my engineer type</p>
<h1 class="p" style="font-size:150px;line-height:.92;font-weight:700;letter-spacing:-5px">${esc(d.personality.name)}</h1>
<p class="p" style="font-size:40px;color:var(--soft);line-height:1.3">${esc(d.personality.tagline)}</p>
</div>
<div class="grid2">${stats.map(([l, v], k) => `<div class="card ${['tone-lime', 'tone-pink', 'tone-yellow', 'tone-orange'][k]}" style="gap:10px"><p class="big" style="font-size:104px;letter-spacing:-3px">${v}</p><p class="p mono" style="font-size:26px;color:var(--muted)">${l}</p></div>`).join('')}</div>
<div class="top mono"><span>peak hour ${d.activity.peakLabel}</span><span style="color:var(--accent)">${esc(repoUrl.replace(/^https?:\/\//, ''))}</span></div>
</div>`;
}

export function slideList(d, h, repoUrl) {
  const builders = [coverSlide, agentsSlide, rhythmSlide];
  if (d.github.found) builders.push(githubSlide);
  if (d.claude.found && d.claude.toolCalls) builders.push(toolkitSlide);
  const n = builders.length + 1;
  const slides = builders.map((b, idx) => b(d, h, idx + 1, n));
  slides.push(outroSlide(d, h, n, n, repoUrl));
  return slides;
}

// ---------- pages ----------

const SCALE_JS = `
function fit(){document.querySelectorAll('[data-fit]').forEach(function(w){var s=w.parentElement.clientWidth/1080;w.style.transform='scale('+s+')';w.parentElement.style.height=(w.offsetHeight*s)+'px';});}
addEventListener('resize',fit);addEventListener('load',fit);document.fonts&&document.fonts.ready.then(fit);fit();`;

export function carouselPage(d, repoUrl) {
  const slides = slideList(d, 1350, repoUrl);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${d.year} Engineer Wrapped · carousel</title>${FONTS}<style>${BASE_CSS}
.page{max-width:560px;margin:0 auto;padding:32px 16px 64px;display:flex;flex-direction:column;gap:24px}
.page h1{font-size:28px;margin:0}.page p{margin:0;color:var(--muted);font-size:16px;line-height:1.5}
.holder{width:100%;overflow:hidden;border-radius:12px}.holder>div{transform-origin:top left;width:1080px}
</style></head><body><main class="page">
<h1>${d.year} Engineer Wrapped</h1>
<p>${slides.length} slides at 1080×1350, sized for an Instagram carousel. The PNGs are in the <code>png</code> folder next to this file.</p>
${slides.map((s) => `<div class="holder"><div data-fit>${s}</div></div>`).join('\n')}
</main><script>${SCALE_JS}</script></body></html>`;
}

export function storyPage(d, repoUrl) {
  const slides = [...slideList(d, 1920, repoUrl), shareCard(d, repoUrl)];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${d.year} Engineer Wrapped</title>${FONTS}<style>${BASE_CSS}
html,body{height:100%;overflow:hidden;background:#050608}
.stage{position:fixed;inset:0;display:flex;align-items:center;justify-content:center}
.view{position:relative;width:1080px;height:1920px;transform-origin:center;border-radius:36px;overflow:hidden}
.s{position:absolute;inset:0;opacity:0;transition:opacity .35s ease;pointer-events:none}
.s.on{opacity:1}
.prog{position:absolute;top:28px;left:40px;right:40px;display:flex;gap:10px;z-index:2}
.prog i{flex:1;height:8px;border-radius:4px;background:rgba(255,255,255,.2);overflow:hidden}
.prog i b{display:block;height:100%;width:0;background:#fff}
.prog i.done b{width:100%}
.nav{position:absolute;top:0;bottom:0;width:40%;z-index:3;background:none;border:0;cursor:pointer}
.nav:focus-visible{outline:6px solid var(--accent);outline-offset:-6px}
.nav.prev{left:0}.nav.next{right:0;width:60%}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
</style></head><body>
<div class="stage"><div class="view" id="view">
<div class="prog" aria-hidden="true">${slides.map(() => '<i><b></b></i>').join('')}</div>
${slides.map((s, idx) => `<section class="s${idx === 0 ? ' on' : ''}" aria-label="Slide ${idx + 1} of ${slides.length}">${s}</section>`).join('\n')}
<button class="nav prev" type="button" aria-label="Previous slide"></button>
<button class="nav next" type="button" aria-label="Next slide"></button>
<p class="sr" aria-live="polite" id="live"></p>
</div></div>
<script>
var cur=0,ss=document.querySelectorAll('.s'),bars=document.querySelectorAll('.prog i'),view=document.getElementById('view');
function go(i){cur=Math.max(0,Math.min(ss.length-1,i));ss.forEach(function(s,k){s.classList.toggle('on',k===cur)});bars.forEach(function(b,k){b.classList.toggle('done',k<=cur)});document.getElementById('live').textContent='Slide '+(cur+1)+' of '+ss.length;}
function fit(){var s=Math.min(innerWidth/1080,innerHeight/1920)*0.96;view.style.transform='scale('+s+')';}
document.querySelector('.prev').onclick=function(){go(cur-1)};document.querySelector('.next').onclick=function(){go(cur+1)};
addEventListener('keydown',function(e){if(e.key==='ArrowRight'||e.key===' ')go(cur+1);if(e.key==='ArrowLeft')go(cur-1);});
addEventListener('resize',fit);fit();go(0);
</script></body></html>`;
}

export function singleSlidePage(slideHtml, height) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>slide</title>${FONTS}
<style>${BASE_CSS}html,body{width:1080px;height:${height}px;overflow:hidden}</style></head><body>${slideHtml}</body></html>`;
}

export function exportSlides(d, repoUrl) {
  return [
    ...slideList(d, 1350, repoUrl).map((html, i) => ({ name: `carousel-${pad2(i + 1)}.png`, html, height: 1350 })),
    { name: 'share-card.png', html: shareCard(d, repoUrl), height: 1920 },
  ];
}
