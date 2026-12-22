// Updates assets/stats.svg, assets/langs.svg and the auto lists in README.md
// from public GitHub data. Runs in GitHub Actions with the built-in token.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const USER = process.env.PROFILE_USER || 'ISHANX007';
const TOKEN = process.env.GITHUB_TOKEN || '';
const DEMO = process.env.PROFILE_DEMO === '1';
const API = 'https://api.github.com';
const ORANGE = '#f97316';

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'profile-stats',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function rest(path) {
  const r = await fetch(API + path, { headers });
  if (!r.ok) throw new Error(`${path} -> ${r.status}`);
  return r.json();
}

async function contributions() {
  if (!TOKEN) return null;
  try {
    const r = await fetch(API + '/graphql', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'query($u:String!){user(login:$u){contributionsCollection{contributionCalendar{totalContributions}}}}',
        variables: { u: USER },
      }),
    });
    const j = await r.json();
    return j?.data?.user?.contributionsCollection?.contributionCalendar?.totalContributions ?? null;
  } catch { return null; }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mdEsc = (s) => String(s ?? '').replace(/[|<>]/g, ' ').replace(/\s+/g, ' ').trim();
const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
const month = (d) => new Date(d).toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' });

const FONT = "'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif";
const STYLE = `
  .t{font:700 18px ${FONT};fill:${ORANGE}}
  .l{font:500 13px ${FONT};fill:#9ba4b5}
  .v{font:700 22px ${FONT};fill:#f0f6fc}
  .s{font:500 11px ${FONT};fill:#6e7681}
  .row{opacity:0;animation:in .6s ease forwards}
  @keyframes in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
  @keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
  .bar{transform-box:fill-box;transform-origin:left;animation:grow 1.1s ease forwards}
  @media (prefers-reduced-motion:reduce){.row,.bar{animation:none;opacity:1}}`;

function card(w, h, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${ORANGE}"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs>
<style>${STYLE}</style>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="14" fill="#0d1117" stroke="url(#g)" stroke-width="1.5"/>
<text class="t" x="24" y="38">${esc(title)}</text>
${body}
</svg>`;
}

function statsSvg(s) {
  const items = [
    ['Merged PRs', s.merged],
    ['Stars earned', s.stars],
    ['Public repos', s.repos],
    ['Followers', s.followers],
  ];
  if (s.contrib != null) items.push(['Contributions (1 yr)', s.contrib]);
  const cols = items.length > 4 ? 3 : 2;
  const cw = 150, rh = 62;
  const body = items.map(([label, val], i) => {
    const x = 24 + (i % cols) * cw, y = 74 + Math.floor(i / cols) * rh;
    return `<g class="row" style="animation-delay:${(i * 0.12).toFixed(2)}s"><text class="v" x="${x}" y="${y}">${esc(fmt(val))}</text><text class="l" x="${x}" y="${y + 20}">${esc(label)}</text></g>`;
  }).join('\n');
  const h = 74 + Math.ceil(items.length / cols) * rh + 6;
  const w = 24 * 2 + cols * cw - 20;
  return card(Math.max(w, 340), h, 'GitHub stats', body + `\n<text class="s" x="24" y="${h - 12}">Updated ${esc(s.updated)}</text>`);
}

const LANG_COLORS = { Kotlin: '#A97BFF', Java: '#b07219', JavaScript: '#f1e05a', TypeScript: '#3178c6', PHP: '#4F5D95', Python: '#3572A5', HTML: '#e34c26', CSS: '#663399', Shell: '#89e051', Dart: '#00B4AB', Go: '#00ADD8' };

function langsSvg(langs) {
  const w = 340, top = 58, rh = 30;
  const list = langs.length ? langs : [['No code yet', 100]];
  const body = list.map(([name, pct], i) => {
    const y = top + i * rh, bw = Math.max(4, Math.round((w - 48) * pct / 100));
    const c = LANG_COLORS[name] || ORANGE;
    return `<g class="row" style="animation-delay:${(i * 0.1).toFixed(2)}s"><text class="l" x="24" y="${y}">${esc(name)}</text><text class="l" x="${w - 24}" y="${y}" text-anchor="end">${pct.toFixed(1)}%</text>
<rect x="24" y="${y + 6}" width="${w - 48}" height="6" rx="3" fill="#21262d"/><rect class="bar" style="animation-delay:${(0.2 + i * 0.1).toFixed(2)}s" x="24" y="${y + 6}" width="${bw}" height="6" rx="3" fill="${c}"/></g>`;
  }).join('\n');
  return card(w, top + list.length * rh + 10, 'Top languages', body);
}

function replaceBlock(md, name, content) {
  const re = new RegExp(`(<!--${name}:START-->)[\\s\\S]*?(<!--${name}:END-->)`);
  return re.test(md) ? md.replace(re, `$1\n${content}\n$2`) : md;
}

async function load() {
  if (DEMO) {
    return {
      user: { public_repos: 8, followers: 12 },
      repos: [
        { name: 'playgram', html_url: '#', description: 'Google Play Console in Telegram', stargazers_count: 3, pushed_at: '2026-12-17' },
        { name: 'ship-from-phone', html_url: '#', description: 'Build, sign and release Android apps using only your phone', stargazers_count: 2, pushed_at: '2026-12-11' },
      ],
      langs: { JavaScript: 60000, Shell: 20000, Kotlin: 9000, HTML: 7000 },
      prs: { total_count: 5, items: [
        { title: 'Add play icon overlay to video covers', html_url: '#', repository_url: 'https://api.github.com/repos/elimu-ai/filamu', number: 216, pull_request: { merged_at: '2026-12-11' } },
      ] },
      contrib: 140,
    };
  }
  const user = await rest(`/users/${USER}`);
  const all = await rest(`/users/${USER}/repos?per_page=100&type=owner&sort=pushed`);
  const repos = all.filter((r) => !r.fork && !r.archived && !r.private && r.name.toLowerCase() !== USER.toLowerCase());
  const langs = {};
  for (const r of repos) {
    try { for (const [k, v] of Object.entries(await rest(`/repos/${USER}/${r.name}/languages`))) langs[k] = (langs[k] || 0) + v; } catch {}
  }
  const prs = await rest(`/search/issues?q=${encodeURIComponent(`author:${USER} is:pr is:merged`)}&sort=updated&order=desc&per_page=50`);
  return { user, repos, langs, prs, contrib: await contributions() };
}

const d = await load();
const total = Object.values(d.langs).reduce((a, b) => a + b, 0) || 1;
const langs = Object.entries(d.langs).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [k, (v / total) * 100]);
const stats = {
  merged: d.prs.total_count,
  stars: d.repos.reduce((a, r) => a + (r.stargazers_count || 0), 0),
  repos: d.user.public_repos,
  followers: d.user.followers,
  contrib: d.contrib,
  updated: new Date().toISOString().slice(0, 10),
};

mkdirSync('assets', { recursive: true });
writeFileSync('assets/stats.svg', statsSvg(stats));
writeFileSync('assets/langs.svg', langsSvg(langs));

const own = new RegExp(`/repos/${USER}/`, 'i');
const external = d.prs.items.filter((p) => !own.test(p.repository_url)).slice(0, 6);
const ossList = external.length
  ? external.map((p) => {
      const repo = p.repository_url.split('/repos/')[1];
      const when = p.pull_request?.merged_at || p.closed_at;
      return `- **${mdEsc(repo)}:** [${mdEsc(p.title)}](${p.html_url}) (merged ${when ? month(when) : ''})`;
    }).join('\n')
  : '- My first contributions are on the way.';
const repoList = [...d.repos]
  .sort((a, b) => (b.stargazers_count - a.stargazers_count) || (new Date(b.pushed_at) - new Date(a.pushed_at)))
  .slice(0, 6)
  .map((r) => `- **[${mdEsc(r.name)}](${r.html_url}):** ${mdEsc(r.description || 'No description yet')}${r.stargazers_count ? ` (${r.stargazers_count} stars)` : ''}`)
  .join('\n');

try {
  let md = readFileSync('README.md', 'utf8');
  md = replaceBlock(md, 'REPOS', repoList);
  md = replaceBlock(md, 'OSS', ossList);
  writeFileSync('README.md', md);
} catch (e) { console.log('README not updated:', e.message); }
console.log(JSON.stringify({ ...stats, langs: langs.length, external: external.length }));
