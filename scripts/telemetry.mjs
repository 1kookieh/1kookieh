// Draws the activity panel of the profile from the GitHub API. No dependencies.
// Usage: GITHUB_TOKEN=... node scripts/telemetry.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const LOGIN = "1kookieh";
const OUT = new URL("../assets/", import.meta.url);
const THEMES = {
  light: { ink: "#1f2328", mute: "#59636e", bar: "#c8102e" },
  dark: { ink: "#f0f6fc", mute: "#9198a1", bar: "#e5484d" },
};
const FONT = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif"`;

const query = `query($login:String!){user(login:$login){
  contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}
}}`;

const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "content-type": "application/json" },
  body: JSON.stringify({ query, variables: { login: LOGIN } }),
});
const body = await response.json();
if (!response.ok || body.errors) throw new Error(`GitHub API: ${response.status} ${JSON.stringify(body.errors ?? body)}`);

const calendar = body.data.user.contributionsCollection.contributionCalendar;
const days = calendar.weeks.flatMap((week) => week.contributionDays);
const weeks = calendar.weeks.map((week) => ({
  date: week.contributionDays[0].date,
  count: week.contributionDays.reduce((sum, day) => sum + day.contributionCount, 0),
}));

let run = 0;
let streak = 0;
for (const day of days) {
  run = day.contributionCount > 0 ? run + 1 : 0;
  streak = Math.max(streak, run);
}

const active = days.filter((day) => day.contributionCount > 0).length;
const label = `${calendar.totalContributions} contributions in the last year, on ${active} days, with a longest streak of ${streak}`;
const month = (date) => new Date(`${date}T00:00:00Z`).toLocaleString("en", { month: "short", timeZone: "UTC" });

// Rounded bars from a square root scale: a very busy week does not flatten the others.
function draw(t, width, size, every) {
  const [top, height] = [size * 2.6, 64];
  const base = top + height;
  const max = Math.max(1, ...weeks.map((week) => week.count));
  const step = width / weeks.length;
  const bar = step * 0.55;
  let out = `<text x="${width / 2}" y="${size}" font-size="${size}" text-anchor="middle" fill="${t.mute}">${label}</text>`;
  let last = month(weeks[0].date);
  let seen = 0;
  weeks.forEach((week, i) => {
    const h = Math.max(bar, Math.sqrt(week.count / max) * height);
    const x = i * step + (step - bar) / 2;
    out += `<rect x="${x.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bar.toFixed(1)}" height="${h.toFixed(1)}" rx="${(bar / 2).toFixed(1)}" fill="${t.bar}" opacity="${week.count ? 1 : 0.25}"/>`;
    const name = month(week.date);
    if (name === last) return;
    last = name;
    if (seen++ % every === 0 && i < weeks.length - 3) out += `<text x="${x.toFixed(1)}" y="${base + size * 1.6}" font-size="${size - 1}" fill="${t.mute}">${name}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${Math.ceil(base + size * 2)}" role="img" aria-label="${label}" ${FONT}>${out}</svg>\n`;
}

mkdirSync(OUT, { recursive: true });
for (const [theme, t] of Object.entries(THEMES)) {
  writeFileSync(new URL(`telemetry-${theme}.svg`, OUT), draw(t, 846, 14, 1));
  writeFileSync(new URL(`telemetry-mobile-${theme}.svg`, OUT), draw(t, 400, 11.5, 2));
}
console.log(label);
