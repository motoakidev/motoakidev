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
