import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { renderCard, renderPage } from "../src/render";

const facts = ["Motoaki", "motoakidev", "Japan", "https://github.com/motoakidev"];

async function get(path: string, ip = "203.0.113.10") {
  const response = await exports.default.fetch(`https://profile.example${path}`, {
    headers: { "CF-Connecting-IP": ip },
  });
  return { response, body: await response.text() };
}

function svgText(svg: string): string {
  return Array.from(svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g), (match) => match[1]).join("\n");
}

function htmlBodyText(html: string): string {
  return html.slice(html.indexOf("<body>")).replace(/<[^>]*>/g, "");
}

function maxAge(response: Response): number {
  const match = /max-age=(\d+)/.exec(response.headers.get("Cache-Control") ?? "");
  return Number(match?.[1]);
}

describe("GET /", () => {
  it("serves the profile facts as a publicly cacheable HTML page", async () => {
    const { response, body } = await get("/");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toContain("public");
    expect(maxAge(response)).toBeGreaterThan(0);
    for (const fact of facts) expect(htmlBodyText(body)).toContain(fact);
  });
});

describe("GET /card.svg", () => {
  it("serves the profile facts as a publicly cacheable SVG card", async () => {
    const { response, body } = await get("/card.svg");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(response.headers.get("Cache-Control")).toContain("public");
    expect(maxAge(response)).toBeGreaterThan(0);
    expect(body).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    for (const fact of facts) expect(svgText(body)).toContain(fact);
  });

  it("renders a light card that differs from the dark one", async () => {
    const dark = await get("/card.svg?theme=dark");
    const light = await get("/card.svg?theme=light");

    expect(light.response.status).toBe(200);
    expect(light.body).not.toBe(dark.body);
    for (const fact of facts) expect(svgText(light.body)).toContain(fact);
  });

  it.each(["/card.svg", "/card.svg?theme=", "/card.svg?theme=sepia"])(
    "falls back to the dark card for %s",
    async (path) => {
      const dark = await get("/card.svg?theme=dark");

      expect((await get(path)).body).toBe(dark.body);
    },
  );
});

describe("any other path", () => {
  it.each(["/card", "/card.svg/", "/index.html", "/favicon.ico"])(
    "returns 404 for %s",
    async (path) => {
      expect((await get(path)).response.status).toBe(404);
    },
  );
});

describe("HTTP methods", () => {
  it.each(["/", "/card.svg"])("returns an empty body for HEAD %s", async (path) => {
    const response = await exports.default.fetch(`https://profile.example${path}`, {
      method: "HEAD",
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });

  it.each(["/", "/card.svg"])("returns 405 for POST %s", async (path) => {
    const response = await exports.default.fetch(`https://profile.example${path}`, {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, HEAD");
  });
});

describe("rate limit", () => {
  it("returns 429 after one client exceeds 60 requests in a minute", async () => {
    const ip = "198.51.100.20";
    for (let i = 0; i < 60; i += 1) {
      expect((await get("/", ip)).response.status).toBe(200);
    }

    const blocked = await get("/card.svg", ip);
    expect(blocked.response.status).toBe(429);
    expect(blocked.response.headers.get("Retry-After")).toBe("60");
    expect(blocked.response.headers.get("Cache-Control")).toBe("no-store");
    expect(blocked.body).toBe("Too Many Requests");

    expect((await get("/", "198.51.100.21")).response.status).toBe(200);
  });
});

describe("escaping", () => {
  const hostile = {
    login: `x" onload="alert(1)`,
    name: "<script>alert(1)</script>",
    location: "Tom & Jerry's <b>",
    url: `https://example.com/?a=1&b="2"`,
  };

  it.each([
    ["HTML page", renderPage(hostile)],
    ["dark SVG card", renderCard(hostile, "dark")],
    ["light SVG card", renderCard(hostile, "light")],
  ])("keeps profile text from becoming markup in the %s", (_name, output) => {
    expect(output).not.toContain("<script>");
    expect(output).not.toContain("<b>");
    expect(output).not.toContain(`" onload="`);
    expect(output).not.toMatch(/&(?!#?\w+;)/);
  });

  it("does not put a javascript URL in the page link", () => {
    const html = renderPage({
      ...hostile,
      url: "javascript:alert(1)",
    });
    expect(html).toContain('href="#"');
    expect(html).not.toContain('href="javascript:');
  });
});
