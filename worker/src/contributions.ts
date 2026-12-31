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

interface CachedStatuses {
  fetchedAt: number;
  statuses: Record<string, ContributionStatus>;
}

interface GitHubPull {
  state?: unknown;
  merged?: unknown;
  merged_at?: unknown;
}

const freshTtlMs = 60 * 60 * 1000;
const staleTtlSeconds = 7 * 24 * 60 * 60;
const cacheKey = "https://contributions.cache/statuses-v1";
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

function isFresh(cached: CachedStatuses, now: number): boolean {
  return now - cached.fetchedAt < freshTtlMs;
}

function withStatuses(
  allowlist: ContributionAllowlistItem[],
  statuses: Record<string, ContributionStatus> | undefined,
): ContributionCardItem[] {
  return allowlist.map((item) => ({
    ...item,
    status: statuses?.[contributionKey(item)] ?? "UNKNOWN",
  }));
}

async function readCache(cache: Cache): Promise<CachedStatuses | undefined> {
  if (memoryCache) return memoryCache;
  try {
    const hit = await cache.match(cacheKey);
    if (!hit) return undefined;
    const parsed = (await hit.json()) as CachedStatuses;
    if (!parsed || typeof parsed.fetchedAt !== "number" || typeof parsed.statuses !== "object") {
      return undefined;
    }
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

async function fetchStatus(
  item: ContributionAllowlistItem,
  fetcher: typeof fetch,
): Promise<ContributionStatus> {
  const url = `https://api.github.com/repos/${item.owner}/${item.repo}/pulls/${item.number}`;
  const response = await fetcher(url, {
    headers: githubHeaders,
  });
  if (!response.ok) {
    await response.body?.cancel();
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
  if (cached && isFresh(cached, now)) {
    return withStatuses(allowlist, cached.statuses);
  }

  const statuses: Record<string, ContributionStatus> = { ...(cached?.statuses ?? {}) };
  let fetchedAny = false;

  await Promise.all(
    allowlist.map(async (item) => {
      try {
        statuses[contributionKey(item)] = await fetchStatus(item, fetcher);
        fetchedAny = true;
      } catch {
        if (!statuses[contributionKey(item)]) {
          statuses[contributionKey(item)] = "UNKNOWN";
        }
      }
    }),
  );

  if (fetchedAny) {
    await writeCache(cache, { fetchedAt: now, statuses });
  }

  return withStatuses(allowlist, statuses);
}

export async function clearContributionCache(cache: Cache = caches.default): Promise<void> {
  memoryCache = undefined;
  try {
    await cache.delete(cacheKey);
  } catch {
    // Tests and local runs still proceed if the Cache API is unavailable.
  }
}
