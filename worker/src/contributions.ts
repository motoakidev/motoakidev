export type ContributionStatus = "OPEN" | "MERGED" | "CLOSED" | "UNKNOWN";

export interface ContributionAllowlistItem {
  owner: string;
  repo: string;
  number: number;
  summary: string;
}

export interface ContributionCardItem extends ContributionAllowlistItem {
  status: ContributionStatus;
}

interface CachedEntry {
  status: ContributionStatus;
  fetchedAt: number;
}

interface CachedStatuses {
  entries: Record<string, CachedEntry>;
}

interface GitHubPull {
  state?: unknown;
  merged?: unknown;
  merged_at?: unknown;
}

const freshTtlMs = 60 * 60 * 1000;
const staleTtlSeconds = 7 * 24 * 60 * 60;
const cacheKey = "https://contributions.cache/statuses-v2";
const githubHeaders = {
  Accept: "application/vnd.github+json",
  "User-Agent": "motoakidev-profile",
  "X-GitHub-Api-Version": "2022-11-28",
};

export const contributionAllowlist: ContributionAllowlistItem[] = [
  {
    owner: "renovatebot",
    repo: "renovate",
    number: 48404,
    summary: "Add an apko manager for apk packages in apko.yaml",
  },
  {
    owner: "citusdata",
    repo: "activerecord-multi-tenant",
    number: 202,
    summary: "Include options[:class_name] in tenant_klass_defined?",
  },
  {
    owner: "mustafaakin",
    repo: "kubernetes-event-exporter",
    number: 43,
    summary: "Read minCount from config.yaml",
  },
  {
    owner: "grosser",
    repo: "parallel",
    number: 331,
    summary: "Add Ruby 3.2 to CI",
  },
];

let memoryCache: CachedStatuses | undefined;

export function contributionKey(item: ContributionAllowlistItem): string {
  return `${item.owner}/${item.repo}#${item.number}`;
}

export function statusFromPull(pull: GitHubPull): ContributionStatus {
  if (pull.merged === true || (typeof pull.merged_at === "string" && pull.merged_at.length > 0)) {
    return "MERGED";
  }
  if (pull.state === "open") return "OPEN";
  if (pull.state === "closed") return "CLOSED";
  return "UNKNOWN";
}

function isEntryFresh(entry: CachedEntry | undefined, now: number): boolean {
  return entry !== undefined && now - entry.fetchedAt < freshTtlMs;
}

function withStatuses(
  allowlist: ContributionAllowlistItem[],
  entries: Record<string, CachedEntry> | undefined,
): ContributionCardItem[] {
  return allowlist.map((item) => ({
    ...item,
    status: entries?.[contributionKey(item)]?.status ?? "UNKNOWN",
  }));
}

function isCachedStatuses(value: unknown): value is CachedStatuses {
  if (!value || typeof value !== "object" || !("entries" in value)) return false;
  const entries = (value as CachedStatuses).entries;
  return Boolean(entries) && typeof entries === "object";
}

async function readCache(cache: Cache): Promise<CachedStatuses | undefined> {
  if (memoryCache) return memoryCache;
  try {
    const hit = await cache.match(cacheKey);
    if (!hit) return undefined;
    const parsed: unknown = await hit.json();
    if (!isCachedStatuses(parsed)) return undefined;
    memoryCache = parsed;
    return parsed;
  } catch {
    return undefined;
  }
}

async function writeCache(cache: Cache, payload: CachedStatuses): Promise<void> {
  memoryCache = payload;
  try {
    await cache.put(
      cacheKey,
      new Response(JSON.stringify(payload), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `max-age=${staleTtlSeconds}`,
        },
      }),
    );
  } catch {
    // Cache API can be unavailable; the in-memory copy still serves this isolate.
  }
}

async function readFailureBody(response: Response): Promise<string> {
  try {
    return (await response.text()).slice(0, 500);
  } catch {
    return "";
  }
}

function logGitHubFailure(
  item: ContributionAllowlistItem,
  details: {
    status?: number;
    statusText?: string;
    remaining?: string | null;
    retryAfter?: string | null;
    body?: string;
    error?: string;
  },
): void {
  console.error({
    event: "github_contribution_status_failed",
    key: contributionKey(item),
    ...details,
  });
}

async function fetchStatus(
  item: ContributionAllowlistItem,
  fetcher: typeof fetch,
): Promise<ContributionStatus> {
  const url = `https://api.github.com/repos/${item.owner}/${item.repo}/pulls/${item.number}`;
  let response: Response;
  try {
    response = await fetcher(url, {
      headers: githubHeaders,
    });
  } catch (error) {
    logGitHubFailure(item, {
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  if (!response.ok) {
    const body = await readFailureBody(response);
    logGitHubFailure(item, {
      status: response.status,
      statusText: response.statusText,
      remaining: response.headers.get("x-ratelimit-remaining"),
      retryAfter: response.headers.get("retry-after"),
      body,
    });
    throw new Error(`GitHub returned ${response.status} for ${contributionKey(item)}`);
  }
  const pull = (await response.json()) as GitHubPull;
  return statusFromPull(pull);
}

export async function loadContributions(
  fetcher: typeof fetch = fetch,
  cache: Cache = caches.default,
  allowlist: ContributionAllowlistItem[] = contributionAllowlist,
  now: number = Date.now(),
): Promise<ContributionCardItem[]> {
  const cached = await readCache(cache);
  const entries: Record<string, CachedEntry> = { ...(cached?.entries ?? {}) };
  const staleItems = allowlist.filter((item) => !isEntryFresh(entries[contributionKey(item)], now));

  if (staleItems.length === 0) {
    return withStatuses(allowlist, entries);
  }

  let fetchedAny = false;

  await Promise.all(
    staleItems.map(async (item) => {
      const key = contributionKey(item);
      try {
        entries[key] = { status: await fetchStatus(item, fetcher), fetchedAt: now };
        fetchedAny = true;
      } catch {
        if (!entries[key]) {
          entries[key] = { status: "UNKNOWN", fetchedAt: 0 };
        }
      }
    }),
  );

  if (fetchedAny) {
    await writeCache(cache, { entries });
  }

  return withStatuses(allowlist, entries);
}

export async function clearContributionCache(cache: Cache = caches.default): Promise<void> {
  memoryCache = undefined;
  try {
    await cache.delete(cacheKey);
  } catch {
    // Tests and local runs still proceed if the Cache API is unavailable.
  }
}
