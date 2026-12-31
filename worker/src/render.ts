import type { ActivitySnapshot } from "./activity";
import type { ContributionCardItem, ContributionStatus } from "./contributions";
import type { Profile } from "./profile";

const palettes = {
  dark: {
    background: "#0d1117",
    border: "#30363d",
    text: "#e6edf3",
    muted: "#9198a1",
    accent: "#58a6ff",
    accentEnd: "#bc8cff",
  },
  light: {
    background: "#ffffff",
    border: "#d1d9e0",
    text: "#1f2328",
    muted: "#59636e",
    accent: "#0969da",
    accentEnd: "#8250df",
  },
};

export type Theme = keyof typeof palettes;

function escapedMarkup(strings: TemplateStringsArray, ...values: (string | number)[]): string {
  const escaped = values.map((value) =>
    String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`),
  );
  return String.raw({ raw: strings }, ...escaped);
}

function safeHttpUrl(value: string): string {
  try {
    const { protocol } = new URL(value);
    if (protocol === "https:" || protocol === "http:") return value;
  } catch {
    return "#";
  }
  return "#";
}

const cardWidth = 480;
const cardHeight = 160;
const contributionsWidth = 760;
const contributionRowHeight = 52;
const contributionsHeaderHeight = 72;
const contributionsFooterPad = 16;
const activityWidth = 760;
const activityHeight = 228;

const statusColors = {
  dark: {
    OPEN: { fill: "#3d2e00", text: "#d29922" },
    MERGED: { fill: "#0d2818", text: "#3fb950" },
    CLOSED: { fill: "#3d1214", text: "#f85149" },
    UNKNOWN: { fill: "#21262d", text: "#9198a1" },
  },
  light: {
    OPEN: { fill: "#fff8c5", text: "#9a6700" },
    MERGED: { fill: "#dafbe1", text: "#1a7f37" },
    CLOSED: { fill: "#ffebe9", text: "#cf222e" },
    UNKNOWN: { fill: "#f6f8fa", text: "#59636e" },
  },
} as const;

export function renderCard(profile: Profile, theme: Theme): string {
  const color = palettes[theme];
  const initial = Array.from(profile.name)[0] ?? "";
  return escapedMarkup`<svg xmlns="http://www.w3.org/2000/svg" width="${cardWidth}" height="${cardHeight}" viewBox="0 0 ${cardWidth} ${cardHeight}" role="img" aria-labelledby="title desc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
  <title id="title">${profile.name} (@${profile.login})</title>
  <desc id="desc">${profile.location}. ${profile.url}</desc>
  <defs>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${color.accent}"/>
      <stop offset="1" stop-color="${color.accentEnd}"/>
    </linearGradient>
  </defs>
  <rect x="0.5" y="0.5" width="${cardWidth - 1}" height="${cardHeight - 1}" rx="12" fill="${color.background}" stroke="${color.border}"/>
  <circle cx="80" cy="80" r="44" fill="url(#accent)"/>
  <text x="80" y="80" text-anchor="middle" dominant-baseline="central" font-size="40" font-weight="700" fill="${color.background}">${initial}</text>
  <text x="148" y="56" font-size="28" font-weight="700" fill="${color.text}">${profile.name}</text>
  <text x="148" y="82" font-size="16" fill="${color.muted}">@${profile.login}</text>
  <path transform="translate(148 96)" fill="${color.muted}" d="M7 0a5 5 0 0 0-5 5c0 3.6 5 9 5 9s5-5.4 5-9a5 5 0 0 0-5-5zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/>
  <text x="168" y="108" font-size="14" fill="${color.muted}">${profile.location}</text>
  <text x="148" y="132" font-size="13" fill="${color.accent}">${profile.url}</text>
</svg>
`;
}

export function contributionsCardSize(itemCount: number): { width: number; height: number } {
  return {
    width: contributionsWidth,
    height: contributionsHeaderHeight + itemCount * contributionRowHeight + contributionsFooterPad,
  };
}

function statusBadge(
  status: ContributionStatus,
  theme: Theme,
  x: number,
  y: number,
): string {
  const color = statusColors[theme][status];
  const width = status === "UNKNOWN" ? 78 : status === "MERGED" ? 68 : 60;
  return escapedMarkup`<rect x="${x}" y="${y}" width="${width}" height="20" rx="10" fill="${color.fill}"/>
  <text x="${x + width / 2}" y="${y + 14}" text-anchor="middle" font-size="11" font-weight="700" fill="${color.text}">${status}</text>`;
}

export function renderContributionsCard(items: ContributionCardItem[], theme: Theme): string {
  const color = palettes[theme];
  const { width, height } = contributionsCardSize(items.length);
  const rows = items
    .map((item, index) => {
      const y = contributionsHeaderHeight + index * contributionRowHeight;
      const label = `${item.owner}/${item.repo} #${item.number}`;
      const rowFill = theme === "light" ? "#f6f8fa" : "#161b22";
      return `<rect x="24" y="${y}" width="${width - 48}" height="44" rx="8" fill="${rowFill}"/>
  ${statusBadge(item.status, theme, 36, y + 12)}
  <text x="128" y="${y + 20}" font-size="13" font-weight="700" fill="${color.text}">${escapeXml(label)}</text>
  <text x="128" y="${y + 36}" font-size="12" fill="${color.muted}">${escapeXml(item.summary)}</text>`;
    })
    .join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
  <title id="title">Upstream contributions</title>
  <desc id="desc">Selected pull requests to other projects, with status from GitHub.</desc>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${color.background}" stroke="${color.border}"/>
  <text x="24" y="36" font-size="18" font-weight="700" fill="${color.text}">Upstream contributions</text>
  <text x="24" y="58" font-size="12" fill="${color.muted}">Selected pull requests. Status comes from GitHub.</text>
  ${rows}
</svg>
`;
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function formatCount(value: number | undefined): string {
  return value === undefined ? "—" : String(value);
}

export function activityCardSize(): { width: number; height: number } {
  return { width: activityWidth, height: activityHeight };
}

export function renderActivityCard(snapshot: ActivitySnapshot, theme: Theme): string {
  const color = palettes[theme];
  const { width, height } = activityCardSize();
  const tileFill = theme === "light" ? "#f6f8fa" : "#161b22";
  const columns = [
    { label: "Past 24 hours", value: snapshot.counts?.pastDay },
    { label: "Past 7 days", value: snapshot.counts?.pastWeek },
    { label: "Past 30 days", value: snapshot.counts?.pastMonth },
  ];
  const tiles = columns
    .map((column, index) => {
      const x = 24 + index * 240;
      return `<rect x="${x}" y="84" width="224" height="72" rx="8" fill="${tileFill}"/>
  <text x="${x + 16}" y="116" font-size="28" font-weight="700" fill="${color.text}">${escapeXml(formatCount(column.value))}</text>
  <text x="${x + 16}" y="140" font-size="13" fill="${color.muted}">${escapeXml(column.label)}</text>`;
    })
    .join("\n  ");
  const asOf =
    snapshot.fetchedAt === undefined
      ? undefined
      : new Date(snapshot.fetchedAt).toISOString().replace(/\.\d{3}Z$/, "Z");
  const footer = snapshot.unavailable
    ? "Counts unavailable. The card does not show zero when GitHub cannot be reached."
    : snapshot.stale
      ? `Showing cached counts from ${asOf}. GitHub could not be refreshed.`
      : "Created pull requests, including drafts, unmerged closes, and his own dependency updates.";
  const footer2 = snapshot.unavailable
    ? "Public repositories only. Bot-authored pull requests are excluded."
    : snapshot.stale
      ? "Created pull requests in public repositories, including his own. Bot authors excluded."
      : `Bot-authored pull requests are excluded. Updated hourly. As of ${asOf ?? "unknown"}.`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
  <title id="title">Public pull requests</title>
  <desc id="desc">Pull requests created by motoakidev in public repositories, including his own, over the past 24 hours, 7 days, and 30 days.</desc>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${color.background}" stroke="${color.border}"/>
  <text x="24" y="36" font-size="18" font-weight="700" fill="${color.text}">Public pull requests</text>
  <text x="24" y="58" font-size="12" fill="${color.muted}">Created by @motoakidev in public repositories, including his own. Rolling windows in UTC.</text>
  ${tiles}
  <text x="24" y="184" font-size="12" fill="${color.muted}">${escapeXml(footer)}</text>
  <text x="24" y="204" font-size="12" fill="${color.muted}">${escapeXml(footer2)}</text>
</svg>
`;
}

export function renderPage(profile: Profile): string {
  const title = `${profile.name} (@${profile.login})`;
  return escapedMarkup`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${title}, ${profile.location}">
<style>
:root { color-scheme: light dark; font-family: system-ui, sans-serif; }
body { margin: 0; min-height: 100vh; display: grid; place-content: center; padding: 1.5rem; box-sizing: border-box; text-align: center; }
h1 { margin: 0; }
img { max-width: 100%; height: auto; }
</style>
</head>
<body>
<main>
<h1>${profile.name}</h1>
<p>@${profile.login} · ${profile.location}</p>
<picture>
<source srcset="/card.svg?theme=light" media="(prefers-color-scheme: light)">
<img src="/card.svg?theme=dark" width="${cardWidth}" height="${cardHeight}" alt="Profile card for ${title}">
</picture>
<p><a href="${safeHttpUrl(profile.url)}">${profile.url}</a></p>
</main>
</body>
</html>
`;
}
