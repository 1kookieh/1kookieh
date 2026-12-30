// Draws the activity panel of the profile from the GitHub API. No dependencies.
// Usage: GITHUB_TOKEN=... node scripts/telemetry.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const LOGIN = "1kookieh";
const OUT = new URL("../assets/", import.meta.url);
// Each level is [top, left side, right side] of a block, from no contributions to the busiest days.
const THEMES = {
  light: {
    ink: "#1f2328", mute: "#59636e",
    levels: [["#eceef1", "#d5d9de", "#c3c9d0"], ["#ffc9c4", "#eba49e", "#d98b85"], ["#f58a86", "#d96a67", "#c05552"], ["#e0474c", "#bd2f36", "#a0232a"], ["#c8102e", "#9c0b23", "#7d081b"]],
  },
  dark: {
    ink: "#f0f6fc", mute: "#9198a1",
    levels: [["#21262d", "#181c22", "#13161b"], ["#6b2530", "#4f1a23", "#3f141b"], ["#a5303f", "#7c222e", "#641a24"], ["#e5484d", "#b03338", "#8f272c"], ["#ff8a80", "#d3605a", "#b04a46"]],
  },
};
const LANGUAGES = { TypeScript: "#3178c6", Python: "#ffb02e", JavaScript: "#e5484d", "C++": "#f34b7d", C: "#8b949e", Java: "#b07219" };
const FONT = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif"`;

const query = `query($login:String!){user(login:$login){
  contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date weekday contributionCount}}}}
  repositories(first:100,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){nodes{languages(first:20){edges{size node{name}}}}}
}}`;

const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "content-type": "application/json" },
  body: JSON.stringify({ query, variables: { login: LOGIN } }),
});
const body = await response.json();
if (!response.ok || body.errors) throw new Error(`GitHub API: ${response.status} ${JSON.stringify(body.errors ?? body)}`);

const { contributionsCollection, repositories } = body.data.user;
const calendar = contributionsCollection.contributionCalendar;
const days = calendar.weeks.flatMap((week) => week.contributionDays);

let run = 0;
let streak = 0;
for (const day of days) {
  run = day.contributionCount > 0 ? run + 1 : 0;
  streak = Math.max(streak, run);
}
const active = days.filter((day) => day.contributionCount > 0).length;
const busiest = Math.max(1, ...days.map((day) => day.contributionCount));
const stats = [
  [calendar.totalContributions, "contributions in the last year"],
  [active, "active days"],
  [streak, "days in the longest streak"],
  [busiest, "contributions on the busiest day"],
];

// Only programming languages: markup and styles would hide the rest.
const bytes = {};
for (const repo of repositories.nodes) for (const { size, node } of repo.languages.edges) if (LANGUAGES[node.name]) bytes[node.name] = (bytes[node.name] ?? 0) + size;
const total = Object.values(bytes).reduce((a, b) => a + b, 0) || 1;
const languages = Object.entries(bytes).sort((a, b) => b[1] - a[1]).map(([name, size]) => [name, size / total]);

const label = `${stats.map(([value, name]) => `${value} ${name}`).join(", ")}. Languages: ${languages.map(([name, share]) => `${name} ${(share * 100).toFixed(1)}%`).join(", ")}`;
const month = (date) => new Date(`${date}T00:00:00Z`).toLocaleString("en", { month: "short", timeZone: "UTC" });
const n = (value) => value.toFixed(1);

// Isometric calendar. Heights use a square root scale: a very busy day does not flatten the others.
function skyline(t, weeks, width, top, tallest, size) {
  const depth = 0.75; // How far each weekday moves to the left, in weeks.
  const dx = width / (weeks.length + 7 * depth);
  const dy = dx * 0.62;
  const slope = 0.12; // How much the year comes down from left to right.
  const at = (w, d) => [(w + (7 - d) * depth) * dx, top + tallest + w * dx * slope + d * dy];
  let out = "";
  let last = month(weeks[0].contributionDays[0].date);
  // From the back to the front, so that the near blocks cover the far ones.
  const blocks = weeks.flatMap((week, w) => week.contributionDays.map((day) => ({ w, d: day.weekday, count: day.contributionCount })));
  blocks.sort((a, b) => a.d - b.d || a.w - b.w);
  for (const { w, d, count } of blocks) {
    const share = Math.sqrt(count / busiest);
    const h = count ? 4 + share * tallest : 1.5;
    const [topColor, left, right] = t.levels[count ? Math.min(4, 1 + Math.floor(share * 4)) : 0];
    const [x, y] = at(w, d);
    const k = 0.88;
    const a = [x, y - h];
    const b = [x + dx * k, y + dx * slope * k - h];
    const c = [b[0] - dx * depth * k, b[1] + dy * k];
    const e = [a[0] - dx * depth * k, a[1] + dy * k];
    const p = (points) => points.map(([px, py]) => `${n(px)} ${n(py)}`).join("L");
    out += `<path fill="${right}" d="M${p([c, b, [b[0], b[1] + h], [c[0], c[1] + h]])}Z"/><path fill="${left}" d="M${p([e, c, [c[0], c[1] + h], [e[0], e[1] + h]])}Z"/><path fill="${topColor}" d="M${p([a, b, c, e])}Z"/>`;
  }
  weeks.forEach((week, w) => {
    const name = month(week.contributionDays[0].date);
    if (name === last) return;
    last = name;
    if (w > weeks.length - 2) return;
    const [x, y] = at(w, 7);
    out += `<text x="${n(x)}" y="${n(y + size + 3)}" font-size="${size}" fill="${t.mute}">${name}</text>`;
  });
  return { out, bottom: top + tallest + weeks.length * dx * slope + 7 * dy + size + 10 };
}

function draw(t, mobile) {
  const width = mobile ? 400 : 846;
  const size = mobile ? 12 : 13;
  const columns = mobile ? 2 : 4;
  let out = "";
  stats.forEach(([value, name], i) => {
    const x = (i % columns) * (width / columns);
    const y = Math.floor(i / columns) * 62;
    out += `<text x="${x}" y="${y + 30}" font-size="32" font-weight="700" fill="${t.ink}">${value}</text><text x="${x}" y="${y + 49}" font-size="${size - (mobile ? 0.5 : 0)}" fill="${t.mute}">${name}</text>`;
  });
  // On a phone, half of the year: the blocks would be too small.
  const weeks = mobile ? calendar.weeks.slice(-27) : calendar.weeks;
  const map = skyline(t, weeks, width, mobile ? 124 : 36, mobile ? 70 : 90, size - 1);
  out += map.out;

  let y = map.bottom + 24;
  let x = 0;
  out += `<clipPath id="bar"><rect y="${n(y)}" width="${width}" height="10" rx="5"/></clipPath><g clip-path="url(#bar)">`;
  for (const [name, share] of languages) {
    out += `<rect x="${n(x)}" y="${n(y)}" width="${n(share * width + 0.5)}" height="10" fill="${LANGUAGES[name]}"/>`;
    x += share * width;
  }
  out += "</g>";
  y += 34;
  const perRow = mobile ? 3 : 6;
  languages.forEach(([name, share], i) => {
    const lx = (i % perRow) * (width / perRow);
    const ly = y + Math.floor(i / perRow) * 24;
    out += `<circle cx="${n(lx + 5)}" cy="${n(ly - 4)}" r="5" fill="${LANGUAGES[name]}"/><text x="${n(lx + 16)}" y="${n(ly)}" font-size="${size}" fill="${t.ink}">${name} <tspan fill="${t.mute}">${(share * 100).toFixed(1)}%</tspan></text>`;
  });
  const height = y + (Math.ceil(languages.length / perRow) - 1) * 24 + 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${Math.ceil(height)}" role="img" aria-label="${label}" ${FONT}>${out}</svg>\n`;
}

mkdirSync(OUT, { recursive: true });
for (const [theme, t] of Object.entries(THEMES)) {
  writeFileSync(new URL(`telemetry-${theme}.svg`, OUT), draw(t, false));
  writeFileSync(new URL(`telemetry-mobile-${theme}.svg`, OUT), draw(t, true));
}
console.log(label);
