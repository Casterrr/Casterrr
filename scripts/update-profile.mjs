// Refreshes the generated parts of the profile README from the GitHub GraphQL API:
//   assets/stats-*.svg       headline numbers and contributions per year
//   assets/languages-*.svg   most used languages
//   assets/cards/*.svg       one card per featured repository
//   README.md                the FEATURED and RECENT blocks between their markers
//
// Needs a token in PROFILE_TOKEN or GITHUB_TOKEN. Only public repositories are
// ever listed, whatever the token can see.

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { THEMES, renderLanguagesCard, renderRepoCard, renderStatsCard } from "./cards.mjs";

const root = new URL("../", import.meta.url);
const path = (p) => new URL(p, root);

const token = process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) {
  console.error("Set PROFILE_TOKEN or GITHUB_TOKEN to a GitHub token.");
  process.exit(1);
}

const config = JSON.parse(await readFile(path("profile.config.json"), "utf8"));
const login = config.login;

async function graphql(query, variables = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: {
          Authorization: `bearer ${token}`,
          "Content-Type": "application/json",
          "User-Agent": "profile-readme-generator",
        },
        body: JSON.stringify({ query, variables }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.errors) {
        throw new Error(`GraphQL ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
      }
      return body.data;
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
  throw lastError;
}

const REPO_FIELDS = `
  name nameWithOwner url description homepageUrl isPrivate isArchived
  stargazerCount createdAt pushedAt
  owner { login }
  primaryLanguage { name color }
  languages(first: 20) { nodes { name color } }
`;

async function fetchProfile() {
  const repos = [];
  let after = null;
  let user;
  do {
    const data = await graphql(
      `query($login: String!, $after: String) {
        user(login: $login) {
          createdAt
          organizations(first: 1) { totalCount }
          repositories(first: 100, after: $after, privacy: PUBLIC, isFork: false,
                       ownerAffiliations: OWNER, orderBy: { field: PUSHED_AT, direction: DESC }) {
            pageInfo { hasNextPage endCursor }
            nodes { ${REPO_FIELDS} }
          }
        }
      }`,
      { login, after },
    );
    user = data.user;
    repos.push(...user.repositories.nodes.filter((r) => !r.isPrivate));
    after = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
  } while (after);
  return { createdAt: user.createdAt, organizations: user.organizations.totalCount, repos };
}

async function fetchContributionsByYear(createdAt) {
  const now = new Date();
  const fields = [];
  for (let year = new Date(createdAt).getUTCFullYear(); year <= now.getUTCFullYear(); year++) {
    const to = year === now.getUTCFullYear() ? now.toISOString() : `${year}-12-31T23:59:59Z`;
    fields.push(
      `y${year}: contributionsCollection(from: "${year}-01-01T00:00:00Z", to: "${to}") { contributionCalendar { totalContributions } }`,
    );
  }
  const data = await graphql(`query($login: String!) { user(login: $login) { ${fields.join("\n")} } }`, { login });
  const years = Object.entries(data.user).map(([key, value]) => ({
    year: Number(key.slice(1)),
    total: value.contributionCalendar.totalContributions,
  }));
  // Start at contributions.since when set, else at the first year with any.
  const since = config.contributions?.since;
  const first = since ? years.findIndex((y) => y.year >= since) : years.findIndex((y) => y.total > 0);
  return first === -1 ? years.slice(-1) : years.slice(first);
}

async function fetchFeatured(entries) {
  if (entries.length === 0) return [];
  const fields = entries.map((entry, i) => {
    const [owner, name] = entry.repo.split("/");
    if (!/^[\w.-]+$/.test(owner ?? "") || !/^[\w.-]+$/.test(name ?? "")) {
      throw new Error(`Bad featured repo "${entry.repo}": use "owner/name".`);
    }
    return `r${i}: repository(owner: "${owner}", name: "${name}") { ${REPO_FIELDS} }`;
  });
  const data = await graphql(`query { ${fields.join("\n")} }`);
  return entries.map((entry, i) => {
    const repo = data[`r${i}`];
    if (!repo) throw new Error(`Featured repo ${entry.repo} was not found.`);
    if (repo.isPrivate) throw new Error(`Featured repo ${entry.repo} is private: feature public repos only.`);
    return { entry, repo };
  });
}

const monthYear = (iso) =>
  new Date(iso).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

function period(repo) {
  const from = new Date(repo.createdAt).getUTCFullYear();
  const to = new Date(repo.pushedAt).getUTCFullYear();
  return from === to ? String(from) : `${from} – ${to}`;
}

function languageStats(repos) {
  const exclude = new Set(config.languages?.exclude ?? []);
  const counts = new Map();
  let repoCount = 0;
  for (const repo of repos) {
    const lang = repo.primaryLanguage;
    if (!lang || exclude.has(lang.name)) continue;
    repoCount++;
    const current = counts.get(lang.name) ?? { name: lang.name, color: lang.color ?? "#8b949e", count: 0 };
    current.count++;
    counts.set(lang.name, current);
  }
  const sorted = [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const top = sorted.slice(0, config.languages?.count ?? 6);
  const rest = sorted.slice(top.length).reduce((sum, l) => sum + l.count, 0);
  if (rest > 0) top.push({ name: "Other", color: "#8b949e", count: rest });
  for (const l of top) l.percent = (l.count / Math.max(1, repoCount)) * 100;
  return { items: top, repoCount, distinct: counts.size };
}

const escapeMarkdown = (s) => String(s).replace(/[\\`*_[\]<>|]/g, (c) => `\\${c}`);
const truncate = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);

function pictureTag(base, alt, width) {
  return (
    `<picture><source media="(prefers-color-scheme: dark)" srcset="${base}-dark.svg">` +
    `<img alt="${alt.replace(/"/g, "&quot;")}" src="${base}-light.svg"${width ? ` width="${width}"` : ""}></picture>`
  );
}

function replaceBlock(readme, name, content) {
  const pattern = new RegExp(`(<!-- ${name}:START -->)[\\s\\S]*?(<!-- ${name}:END -->)`);
  if (!pattern.test(readme)) throw new Error(`README.md has no <!-- ${name}:START --> / <!-- ${name}:END --> markers.`);
  return readme.replace(pattern, (_, start, end) => `${start}\n${content}\n${end}`);
}

async function writeThemed(base, render) {
  for (const [name, theme] of Object.entries(THEMES)) {
    await writeFile(path(`${base}-${name}.svg`), render(theme));
  }
}

// ---------------------------------------------------------------------------

const profile = await fetchProfile();
const ownRepos = profile.repos.filter((r) => r.name.toLowerCase() !== login.toLowerCase());
const [contributionsByYear, featured] = await Promise.all([
  fetchContributionsByYear(profile.createdAt),
  fetchFeatured(config.featured ?? []),
]);
const languages = languageStats(ownRepos);

await mkdir(path("assets/"), { recursive: true });
await rm(path("assets/cards/"), { recursive: true, force: true });
await mkdir(path("assets/cards/"), { recursive: true });

const stats = {
  login,
  publicRepos: ownRepos.length,
  totalContributions: contributionsByYear.reduce((sum, y) => sum + y.total, 0),
  languageCount: languages.distinct,
  organizations: profile.organizations,
  contributionsByYear,
};
await writeThemed("assets/stats", (t) => renderStatsCard(stats, t));
await writeThemed("assets/languages", (t) => renderLanguagesCard(languages, t));

const featuredTags = [];
for (const { entry, repo } of featured) {
  const slug = repo.nameWithOwner.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const title = entry.title ?? repo.name;
  // entry.language overrides GitHub's guess, e.g. when generated HTML outweighs the code.
  const language = entry.language
    ? (repo.languages.nodes.find((l) => l.name === entry.language) ?? { name: entry.language })
    : repo.primaryLanguage;
  await writeThemed(`assets/cards/${slug}`, (t) =>
    renderRepoCard(
      {
        title,
        description: entry.description ?? repo.description ?? "",
        language: language?.name,
        languageColor: language?.color,
        stars: repo.stargazerCount,
        period: period(repo),
        homepage: repo.homepageUrl,
      },
      t,
    ),
  );
  featuredTags.push(`<a href="${repo.url}">${pictureTag(`assets/cards/${slug}`, title, "49%")}</a>`);
}

const exclude = new Set([login, ...(config.recent?.exclude ?? [])].map((n) => n.toLowerCase()));
const recent = ownRepos
  .filter((r) => !r.isArchived && !exclude.has(r.name.toLowerCase()))
  .sort((a, b) => b.pushedAt.localeCompare(a.pushedAt))
  .slice(0, config.recent?.count ?? 5)
  .map((r) => {
    const meta = [r.primaryLanguage?.name, `updated ${monthYear(r.pushedAt)}`].filter(Boolean).join(" · ");
    const description = r.description ? `<br>${escapeMarkdown(truncate(r.description.trim(), 150))}` : "";
    return `- **[${escapeMarkdown(r.name)}](${r.url})** · ${meta}${description}`;
  });

let readme = await readFile(path("README.md"), "utf8");
readme = replaceBlock(readme, "FEATURED", `<p align="center">\n${featuredTags.join("\n")}\n</p>`);
readme = replaceBlock(readme, "RECENT", recent.join("\n"));
await writeFile(path("README.md"), readme);

console.log(
  `Updated: ${stats.publicRepos} public repos, ${stats.totalContributions} contributions, ` +
    `${featured.length} featured cards, ${recent.length} recent repos.`,
);
