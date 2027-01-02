import type { ActivitySnapshot } from "./activity";
import type { ContributionCardItem, ContributionStatus } from "./contributions";
import type { Profile } from "./profile";
import { timelineEntries, timelineTitle, type TimelineEntry } from "./timeline";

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

const cardWidth = 760;
const cardHeight = 160;
const contributionsWidth = 760;
const contributionRowHeight = 52;
const contributionsHeaderHeight = 72;
const contributionsFooterPad = 16;
const activityWidth = 760;
const activityHeight = 228;
const activityPad = 24;
const activityTileGap = 20;
const activityTileWidth = 224;
const timelineWidth = 760;
const timelineHeaderHeight = 64;
const timelineFooterPad = 20;
const timelineLineX = 36;
const timelineTextX = 64;
const timelineTextRight = 736;
const timelineTextWidth = timelineTextRight - timelineTextX;
const timelineItemTextX = 76;
const timelineItemTextWidth = timelineTextRight - timelineItemTextX;
const timelinePeriodSize = 12;
const timelineCompanySize = 16;
const timelineRoleSize = 13;
const timelineItemPeriodSize = 12;
const timelineItemTextSize = 13;
const timelinePeriodLine = 16;
const timelineCompanyLine = 22;
const timelineRoleLine = 18;
const timelineItemPeriodLine = 16;
const timelineItemTextLine = 18;
const timelineBlockGap = 16;
const timelineItemGap = 10;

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
  <circle cx="220" cy="80" r="44" fill="url(#accent)"/>
  <text x="220" y="80" text-anchor="middle" dominant-baseline="central" font-size="40" font-weight="700" fill="${color.background}">${initial}</text>
  <text x="288" y="56" font-size="28" font-weight="700" fill="${color.text}">${profile.name}</text>
  <text x="288" y="82" font-size="16" fill="${color.muted}">@${profile.login}</text>
  <path transform="translate(288 96)" fill="${color.muted}" d="M7 0a5 5 0 0 0-5 5c0 3.6 5 9 5 9s5-5.4 5-9a5 5 0 0 0-5-5zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/>
  <text x="308" y="108" font-size="14" fill="${color.muted}">${profile.location}</text>
  <text x="288" y="132" font-size="13" fill="${color.accent}">${profile.url}</text>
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

function glyphWidth(char: string, fontSize: number, bold: boolean): number {
  const scale = bold ? 1.08 : 1;
  if (char === " ") return fontSize * 0.34 * scale;
  if ("ilI.,:;!'|".includes(char)) return fontSize * 0.36 * scale;
  if ("mwMW@".includes(char)) return fontSize * 0.92 * scale;
  if (char >= "A" && char <= "Z") return fontSize * 0.74 * scale;
  if (char >= "0" && char <= "9") return fontSize * 0.64 * scale;
  if (char === "–" || char === "—" || char === "-") return fontSize * 0.58 * scale;
  return fontSize * 0.58 * scale;
}

export function measureSvgText(text: string, fontSize: number, bold = false): number {
  let width = 0;
  for (const char of text) width += glyphWidth(char, fontSize, bold);
  return width;
}

export function wrapSvgText(
  text: string,
  maxWidth: number,
  fontSize: number,
  bold = false,
): string[] {
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let current = "";

  const pushBrokenWord = (word: string): string => {
    let chunk = "";
    for (const char of word) {
      const next = chunk + char;
      if (chunk.length > 0 && measureSvgText(next, fontSize, bold) > maxWidth) {
        lines.push(chunk);
        chunk = char;
      } else {
        chunk = next;
      }
    }
    return chunk;
  };

  for (const word of words) {
    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (measureSvgText(candidate, fontSize, bold) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current.length > 0) lines.push(current);
    current =
      measureSvgText(word, fontSize, bold) <= maxWidth ? word : pushBrokenWord(word);
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

interface TimelineItemLayout {
  period?: string;
  lines: string[];
}

interface TimelineBlockLayout {
  entry: TimelineEntry;
  periodLines: string[];
  companyLines: string[];
  roleLines: string[];
  items: TimelineItemLayout[];
  height: number;
}

function layoutTimelineBlock(entry: TimelineEntry): TimelineBlockLayout {
  const periodLines = wrapSvgText(entry.period, timelineTextWidth, timelinePeriodSize);
  const companyLines = wrapSvgText(entry.company, timelineTextWidth, timelineCompanySize, true);
  const roleLines = wrapSvgText(entry.role, timelineTextWidth, timelineRoleSize);
  const items = entry.items.map((item) => ({
    period: item.period,
    lines: wrapSvgText(item.text, timelineItemTextWidth, timelineItemTextSize),
  }));

  let height = 16;
  height += periodLines.length * timelinePeriodLine;
  height += companyLines.length * timelineCompanyLine;
  height += roleLines.length * timelineRoleLine;
  if (items.length > 0) height += 8;
  for (const [index, item] of items.entries()) {
    if (item.period) height += timelineItemPeriodLine;
    height += item.lines.length * timelineItemTextLine;
    if (index < items.length - 1) height += timelineItemGap;
  }
  height += 16;
  return { entry, periodLines, companyLines, roleLines, items, height };
}

function timelineBlocks(): TimelineBlockLayout[] {
  return timelineEntries.map(layoutTimelineBlock);
}

export function timelineCardSize(): { width: number; height: number } {
  const blocks = timelineBlocks();
  const body = blocks.reduce((sum, block) => sum + block.height, 0);
  const gaps = Math.max(0, blocks.length - 1) * timelineBlockGap;
  return {
    width: timelineWidth,
    height: timelineHeaderHeight + body + gaps + timelineFooterPad,
  };
}

function renderWrappedText(
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
  fontSize: number,
  fill: string,
  weight?: string,
): { markup: string; nextY: number } {
  const markup = lines
    .map((line, index) => {
      const weightAttr = weight ? ` font-weight="${weight}"` : "";
      return `<text x="${x}" y="${y + index * lineHeight}" font-size="${fontSize}"${weightAttr} fill="${fill}">${escapeXml(line)}</text>`;
    })
    .join("\n  ");
  return { markup, nextY: y + lines.length * lineHeight };
}

export function renderTimelineCard(theme: Theme): string {
  const color = palettes[theme];
  const { width, height } = timelineCardSize();
  const blocks = timelineBlocks();
  const tileFill = theme === "light" ? "#f6f8fa" : "#161b22";
  const tiles: string[] = [];
  const marks: string[] = [];
  let y = timelineHeaderHeight;
  const lineTop = y + 18;
  let lineBottom = lineTop;

  for (const [index, block] of blocks.entries()) {
    const blockY = y;
    tiles.push(
      `<rect x="52" y="${blockY}" width="${width - 76}" height="${block.height}" rx="8" fill="${tileFill}"/>`,
    );
    const dotY = blockY + 22;
    lineBottom = dotY;
    marks.push(`<circle cx="${timelineLineX}" cy="${dotY}" r="5" fill="${color.accent}"/>`);

    let textY = blockY + 22;
    const period = renderWrappedText(
      block.periodLines,
      timelineTextX,
      textY,
      timelinePeriodLine,
      timelinePeriodSize,
      color.muted,
    );
    marks.push(period.markup);
    textY = period.nextY + 4;

    const company = renderWrappedText(
      block.companyLines,
      timelineTextX,
      textY,
      timelineCompanyLine,
      timelineCompanySize,
      color.text,
      "700",
    );
    marks.push(company.markup);
    textY = company.nextY + 2;

    const role = renderWrappedText(
      block.roleLines,
      timelineTextX,
      textY,
      timelineRoleLine,
      timelineRoleSize,
      color.accent,
    );
    marks.push(role.markup);
    textY = role.nextY;

    if (block.items.length > 0) textY += 8;
    for (const [itemIndex, item] of block.items.entries()) {
      if (item.period) {
        const itemPeriod = renderWrappedText(
          wrapSvgText(item.period, timelineItemTextWidth, timelineItemPeriodSize),
          timelineItemTextX,
          textY,
          timelineItemPeriodLine,
          timelineItemPeriodSize,
          color.muted,
        );
        marks.push(itemPeriod.markup);
        textY = itemPeriod.nextY;
      }
      const itemText = renderWrappedText(
        item.lines,
        timelineItemTextX,
        textY,
        timelineItemTextLine,
        timelineItemTextSize,
        color.text,
      );
      marks.push(itemText.markup);
      textY = itemText.nextY;
      if (itemIndex < block.items.length - 1) textY += timelineItemGap;
    }

    y += block.height;
    if (index < blocks.length - 1) y += timelineBlockGap;
  }

  const timelineLine =
    blocks.length === 0
      ? ""
      : `<line x1="${timelineLineX}" y1="${lineTop}" x2="${timelineLineX}" y2="${lineBottom}" stroke="${color.border}" stroke-width="2"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
  <title id="title">${escapeXml(timelineTitle)}</title>
  <desc id="desc">Career timeline.</desc>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${color.background}" stroke="${color.border}"/>
  <text x="24" y="36" font-size="18" font-weight="700" fill="${color.text}">${escapeXml(timelineTitle)}</text>
  ${tiles.join("\n  ")}
  ${timelineLine}
  ${marks.join("\n  ")}
</svg>
`;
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
      const x = activityPad + index * (activityTileWidth + activityTileGap);
      return `<rect x="${x}" y="84" width="${activityTileWidth}" height="72" rx="8" fill="${tileFill}"/>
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
