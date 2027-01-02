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

const cardWidth = 400;
const cardPad = 20;
const titleSize = 20;
const bodySize = 16;
const secondarySize = 15;
const titleLine = 26;
const bodyLine = 22;
const secondaryLine = 20;

const contributionsWidth = cardWidth;
const contributionsPad = 16;
const activityWidth = cardWidth;
const activityPad = 16;
const timelineWidth = cardWidth;
const timelineHeaderHeight = 56;
const timelineFooterPad = 20;
const timelineLineX = 28;
const timelineTextX = 48;
const timelineTextRight = 380;
const timelineTextWidth = timelineTextRight - timelineTextX;
const timelineItemTextX = 56;
const timelineItemTextWidth = timelineTextRight - timelineItemTextX;
const timelinePeriodSize = secondarySize;
const timelineCompanySize = 18;
const timelineRoleSize = bodySize;
const timelineItemPeriodSize = secondarySize;
const timelineItemTextSize = bodySize;
const timelinePeriodLine = secondaryLine;
const timelineCompanyLine = 24;
const timelineRoleLine = bodyLine;
const timelineItemPeriodLine = secondaryLine;
const timelineItemTextLine = bodyLine;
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
    const parts = word.split(/(?<=[/-])/).filter((part) => part.length > 0);
    let chunk = "";
    const flushChunk = () => {
      if (chunk.length > 0) {
        lines.push(chunk);
        chunk = "";
      }
    };
    for (const part of parts) {
      const next = chunk + part;
      if (chunk.length > 0 && measureSvgText(next, fontSize, bold) > maxWidth) {
        flushChunk();
      }
      if (measureSvgText(part, fontSize, bold) <= maxWidth) {
        chunk += part;
        continue;
      }
      flushChunk();
      let piece = "";
      for (const char of part) {
        const candidate = piece + char;
        if (piece.length > 0 && measureSvgText(candidate, fontSize, bold) > maxWidth) {
          lines.push(piece);
          piece = char;
        } else {
          piece = candidate;
        }
      }
      chunk = piece;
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

export function renderCard(profile: Profile, theme: Theme): string {
  const color = palettes[theme];
  const initial = Array.from(profile.name)[0] ?? "";
  const textX = 112;
  const urlLines = wrapSvgText(profile.url, cardWidth - textX - cardPad, secondarySize);
  const cardHeight = Math.max(168, 140 + urlLines.length * secondaryLine);
  const url = renderWrappedText(urlLines, textX, 132, secondaryLine, secondarySize, color.accent);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${cardWidth}" height="${cardHeight}" viewBox="0 0 ${cardWidth} ${cardHeight}" role="img" aria-labelledby="title desc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
  <title id="title">${escapeXml(profile.name)} (@${escapeXml(profile.login)})</title>
  <desc id="desc">${escapeXml(profile.location)}. ${escapeXml(profile.url)}</desc>
  <defs>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${color.accent}"/>
      <stop offset="1" stop-color="${color.accentEnd}"/>
    </linearGradient>
  </defs>
  <rect x="0.5" y="0.5" width="${cardWidth - 1}" height="${cardHeight - 1}" rx="12" fill="${color.background}" stroke="${color.border}"/>
  <circle cx="64" cy="${cardHeight / 2}" r="40" fill="url(#accent)"/>
  <text x="64" y="${cardHeight / 2}" text-anchor="middle" dominant-baseline="central" font-size="36" font-weight="700" fill="${color.background}">${escapeXml(initial)}</text>
  <text x="${textX}" y="56" font-size="24" font-weight="700" fill="${color.text}">${escapeXml(profile.name)}</text>
  <text x="${textX}" y="82" font-size="${bodySize}" fill="${color.muted}">@${escapeXml(profile.login)}</text>
  <path transform="translate(${textX} 96)" fill="${color.muted}" d="M7 0a5 5 0 0 0-5 5c0 3.6 5 9 5 9s5-5.4 5-9a5 5 0 0 0-5-5zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/>
  <text x="${textX + 20}" y="108" font-size="${secondarySize}" fill="${color.muted}">${escapeXml(profile.location)}</text>
  ${url.markup}
</svg>
`;
}

function statusBadgeWidth(status: ContributionStatus): number {
  switch (status) {
    case "UNKNOWN":
      return 92;
    case "MERGED":
      return 80;
    case "OPEN":
    case "CLOSED":
      return 72;
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

interface ContributionRowLayout {
  item: ContributionCardItem;
  labelLines: string[];
  summaryLines: string[];
  height: number;
}

function layoutContributionRows(items: ContributionCardItem[]): ContributionRowLayout[] {
  return items.map((item) => {
    const badgeWidth = statusBadgeWidth(item.status);
    const textWidth = contributionsWidth - contributionsPad * 2 - 24 - badgeWidth - 12;
    const label = `${item.owner}/${item.repo} #${item.number}`;
    const labelLines = wrapSvgText(label, textWidth, bodySize, true);
    const summaryLines = wrapSvgText(item.summary, textWidth, secondarySize);
    const height = 16 + labelLines.length * bodyLine + 4 + summaryLines.length * secondaryLine + 12;
    return { item, labelLines, summaryLines, height };
  });
}

export function contributionsCardSize(items: ContributionCardItem[]): { width: number; height: number } {
  const subtitle = wrapSvgText(
    "Selected pull requests. Status comes from GitHub.",
    contributionsWidth - contributionsPad * 2,
    secondarySize,
  );
  const headerHeight = 28 + titleLine + subtitle.length * secondaryLine + 8;
  const rows = layoutContributionRows(items);
  const body = rows.reduce((sum, row) => sum + row.height + 8, 0);
  return {
    width: contributionsWidth,
    height: headerHeight + body + 8,
  };
}

function statusBadge(
  status: ContributionStatus,
  theme: Theme,
  x: number,
  y: number,
): string {
  const color = statusColors[theme][status];
  const width = statusBadgeWidth(status);
  return escapedMarkup`<rect x="${x}" y="${y}" width="${width}" height="24" rx="12" fill="${color.fill}"/>
  <text x="${x + width / 2}" y="${y + 17}" text-anchor="middle" font-size="15" font-weight="700" fill="${color.text}">${status}</text>`;
}

export function renderContributionsCard(items: ContributionCardItem[], theme: Theme): string {
  const color = palettes[theme];
  const { width, height } = contributionsCardSize(items);
  const subtitle = wrapSvgText(
    "Selected pull requests. Status comes from GitHub.",
    width - contributionsPad * 2,
    secondarySize,
  );
  const subtitleBlock = renderWrappedText(
    subtitle,
    contributionsPad,
    58,
    secondaryLine,
    secondarySize,
    color.muted,
  );
  const rows = layoutContributionRows(items);
  let y = 58 + subtitle.length * secondaryLine + 8;
  const rowFill = theme === "light" ? "#f6f8fa" : "#161b22";
  const rowMarkup = rows
    .map((row) => {
      const badgeWidth = statusBadgeWidth(row.item.status);
      const textX = contributionsPad + 12 + badgeWidth + 12;
      const block = `<rect x="${contributionsPad}" y="${y}" width="${width - contributionsPad * 2}" height="${row.height}" rx="8" fill="${rowFill}"/>
  ${statusBadge(row.item.status, theme, contributionsPad + 12, y + 12)}
  ${renderWrappedText(row.labelLines, textX, y + 28, bodyLine, bodySize, color.text, "700").markup}
  ${renderWrappedText(row.summaryLines, textX, y + 28 + row.labelLines.length * bodyLine + 4, secondaryLine, secondarySize, color.muted).markup}`;
      y += row.height + 8;
      return block;
    })
    .join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
  <title id="title">Upstream contributions</title>
  <desc id="desc">Selected pull requests to other projects, with status from GitHub.</desc>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${color.background}" stroke="${color.border}"/>
  <text x="${contributionsPad}" y="36" font-size="${titleSize}" font-weight="700" fill="${color.text}">Upstream contributions</text>
  ${subtitleBlock.markup}
  ${rowMarkup}
</svg>
`;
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
      `<rect x="40" y="${blockY}" width="${width - 56}" height="${block.height}" rx="8" fill="${tileFill}"/>`,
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
  <text x="20" y="36" font-size="${titleSize}" font-weight="700" fill="${color.text}">${escapeXml(timelineTitle)}</text>
  ${tiles.join("\n  ")}
  ${timelineLine}
  ${marks.join("\n  ")}
</svg>
`;
}

function formatCount(value: number | undefined): string {
  return value === undefined ? "—" : String(value);
}

function activityCopy(snapshot: ActivitySnapshot): { subtitle: string; footer: string; footer2: string } {
  const asOf =
    snapshot.fetchedAt === undefined
      ? undefined
      : new Date(snapshot.fetchedAt).toISOString().replace(/\.\d{3}Z$/, "Z");
  const subtitle = "Created by @motoakidev in public repositories, including his own. Rolling windows in UTC.";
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
  return { subtitle, footer, footer2 };
}

export function activityCardSize(snapshot: ActivitySnapshot): { width: number; height: number } {
  const copy = activityCopy(snapshot);
  const textWidth = activityWidth - activityPad * 2;
  const subtitle = wrapSvgText(copy.subtitle, textWidth, secondarySize);
  const footer = wrapSvgText(copy.footer, textWidth, secondarySize);
  const footer2 = wrapSvgText(copy.footer2, textWidth, secondarySize);
  const tilesHeight = 3 * 64 + 2 * 10;
  return {
    width: activityWidth,
    height:
      28 +
      titleLine +
      subtitle.length * secondaryLine +
      12 +
      tilesHeight +
      16 +
      footer.length * secondaryLine +
      footer2.length * secondaryLine +
      16,
  };
}

export function renderActivityCard(snapshot: ActivitySnapshot, theme: Theme): string {
  const color = palettes[theme];
  const { width, height } = activityCardSize(snapshot);
  const tileFill = theme === "light" ? "#f6f8fa" : "#161b22";
  const copy = activityCopy(snapshot);
  const textWidth = width - activityPad * 2;
  const subtitle = wrapSvgText(copy.subtitle, textWidth, secondarySize);
  const footer = wrapSvgText(copy.footer, textWidth, secondarySize);
  const footer2 = wrapSvgText(copy.footer2, textWidth, secondarySize);
  const subtitleBlock = renderWrappedText(
    subtitle,
    activityPad,
    58,
    secondaryLine,
    secondarySize,
    color.muted,
  );
  const columns = [
    { label: "Past 24 hours", value: snapshot.counts?.pastDay },
    { label: "Past 7 days", value: snapshot.counts?.pastWeek },
    { label: "Past 30 days", value: snapshot.counts?.pastMonth },
  ];
  let tileY = 58 + subtitle.length * secondaryLine + 12;
  const tiles = columns
    .map((column) => {
      const markup = `<rect x="${activityPad}" y="${tileY}" width="${width - activityPad * 2}" height="64" rx="8" fill="${tileFill}"/>
  <text x="${activityPad + 16}" y="${tileY + 40}" font-size="28" font-weight="700" fill="${color.text}">${escapeXml(formatCount(column.value))}</text>
  <text x="${activityPad + 88}" y="${tileY + 40}" font-size="${bodySize}" fill="${color.muted}">${escapeXml(column.label)}</text>`;
      tileY += 74;
      return markup;
    })
    .join("\n  ");
  const footerY = tileY + 8;
  const footerBlock = renderWrappedText(
    footer,
    activityPad,
    footerY,
    secondaryLine,
    secondarySize,
    color.muted,
  );
  const footer2Block = renderWrappedText(
    footer2,
    activityPad,
    footerBlock.nextY,
    secondaryLine,
    secondarySize,
    color.muted,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
  <title id="title">Public pull requests</title>
  <desc id="desc">Pull requests created by motoakidev in public repositories, including his own, over the past 24 hours, 7 days, and 30 days.</desc>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${color.background}" stroke="${color.border}"/>
  <text x="${activityPad}" y="36" font-size="${titleSize}" font-weight="700" fill="${color.text}">Public pull requests</text>
  ${subtitleBlock.markup}
  ${tiles}
  ${footerBlock.markup}
  ${footer2Block.markup}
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
<img src="/card.svg?theme=dark" width="${cardWidth}" height="168" alt="Profile card for ${title}">
</picture>
<p><a href="${safeHttpUrl(profile.url)}">${profile.url}</a></p>
</main>
</body>
</html>
`;
}
