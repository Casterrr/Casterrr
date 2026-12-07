// SVG renderers for the profile README. Every card is drawn twice, once per
// GitHub theme, and the README picks one with <picture> + prefers-color-scheme.

export const THEMES = {
  light: {
    bg: "#ffffff",
    border: "#d0d7de",
    subtle: "#f6f8fa",
    text: "#1f2328",
    muted: "#59636e",
    accent: "#0969da",
    bar: "#1a7f37",
    track: "#d0d7de",
  },
  dark: {
    bg: "#0d1117",
    border: "#30363d",
    subtle: "#161b22",
    text: "#e6edf3",
    muted: "#9198a1",
    accent: "#4493f8",
    bar: "#3fb950",
    track: "#30363d",
  },
};

const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Noto Sans', Helvetica, Arial, sans-serif`;

// Octicons (MIT): repo-16 and star-16.
const ICON_REPO =
  "M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z";
const ICON_STAR =
  "M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Zm0 2.445L6.615 5.5a.75.75 0 0 1-.564.41l-3.097.45 2.24 2.184a.75.75 0 0 1 .216.664l-.528 3.084 2.769-1.456a.75.75 0 0 1 .698 0l2.77 1.456-.53-3.084a.75.75 0 0 1 .216-.664l2.24-2.183-3.096-.45a.75.75 0 0 1-.564-.41L8 2.694Z";

export function escapeXml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c],
  );
}

const fmt = (n) => Number(n).toLocaleString("en-US");

// Rough width of a string in the system sans-serif, good enough to lay out
// inline items without measuring real glyphs.
const textWidth = (s, size) => String(s).length * size * 0.56;

// Breaks text into at most maxLines lines of maxChars, ending with an
// ellipsis when it does not fit.
export function wrapText(text, maxChars, maxLines) {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  let i = 0;
  for (; i < words.length; i++) {
    const word = words[i].length > maxChars ? words[i].slice(0, maxChars - 1) + "…" : words[i];
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
      continue;
    }
    lines.push(current);
    current = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines) {
    if (current) lines.push(current);
    return lines;
  }
  // Ran out of lines with words left: shorten the last line and add "…".
  let last = lines[maxLines - 1];
  while (last.length > maxChars - 1) last = last.slice(0, last.lastIndexOf(" ")) || last.slice(0, maxChars - 1);
  lines[maxLines - 1] = `${last.replace(/[\s.,;:–-]+$/, "")}…`;
  return lines;
}

function frame(width, height, theme, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style>text { font-family: ${FONT}; }</style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${theme.bg}" stroke="${theme.border}"/>
${body}
</svg>
`;
}

/**
 * Overview card: four headline numbers and a bar chart of contributions per year.
 * stats: { login, publicRepos, totalContributions, languageCount,
 *          contributionsByYear: [{ year, total }] }
 */
export function renderStatsCard(stats, t) {
  const W = 840;
  const pad = 28;
  const inner = W - pad * 2;
  const parts = [];

  parts.push(`  <text x="${pad}" y="44" font-size="18" font-weight="600" fill="${t.text}">GitHub in numbers</text>`);
  parts.push(`  <text x="${W - pad}" y="44" font-size="13" fill="${t.muted}" text-anchor="end">@${escapeXml(stats.login)}</text>`);

  const kpis = [
    { value: fmt(stats.publicRepos), label: "public repositories" },
    { value: fmt(stats.totalContributions), label: `contributions since ${stats.contributionsByYear[0]?.year ?? ""}` },
    { value: fmt(stats.languageCount), label: "languages in my repos" },
    { value: fmt(stats.contributionsByYear.length), label: "years contributing" },
  ];
  const gap = 16;
  const tileW = (inner - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((k, i) => {
    const x = pad + i * (tileW + gap);
    parts.push(`  <rect x="${x}" y="64" width="${tileW}" height="76" rx="8" fill="${t.subtle}" stroke="${t.border}"/>`);
    parts.push(`  <text x="${x + 16}" y="101" font-size="26" font-weight="700" fill="${t.text}">${escapeXml(k.value)}</text>`);
    parts.push(`  <text x="${x + 16}" y="125" font-size="12" fill="${t.muted}">${escapeXml(k.label)}</text>`);
  });

  parts.push(`  <text x="${pad}" y="178" font-size="13" font-weight="600" fill="${t.text}">Contributions per year</text>`);

  const years = stats.contributionsByYear;
  const baseline = 286;
  const maxBar = 78;
  const max = Math.max(1, ...years.map((y) => y.total));
  const slot = inner / Math.max(1, years.length);
  const bw = Math.min(56, slot * 0.55);
  parts.push(`  <line x1="${pad}" y1="${baseline + 0.5}" x2="${W - pad}" y2="${baseline + 0.5}" stroke="${t.track}"/>`);
  years.forEach((y, i) => {
    const h = y.total > 0 ? Math.max(3, Math.round((y.total / max) * maxBar)) : 0;
    const x = pad + i * slot + (slot - bw) / 2;
    const cx = x + bw / 2;
    if (h > 0) {
      parts.push(`  <rect x="${x.toFixed(1)}" y="${baseline - h}" width="${bw.toFixed(1)}" height="${h}" rx="4" fill="${t.bar}"/>`);
    }
    parts.push(`  <text x="${cx.toFixed(1)}" y="${baseline - h - 7}" font-size="12" font-weight="600" fill="${t.text}" text-anchor="middle">${fmt(y.total)}</text>`);
    parts.push(`  <text x="${cx.toFixed(1)}" y="${baseline + 20}" font-size="12" fill="${t.muted}" text-anchor="middle">${y.year}</text>`);
  });

  return frame(W, 322, t, `GitHub in numbers for @${stats.login}`, parts.join("\n"));
}

/**
 * Language card: a stacked bar and a legend.
 * langs: { items: [{ name, color, count, percent }], repoCount }
 */
export function renderLanguagesCard(langs, t) {
  const W = 840;
  const pad = 28;
  const inner = W - pad * 2;
  const cols = 4;
  const rows = Math.ceil(langs.items.length / cols);
  const H = 104 + rows * 28 + 10;
  const parts = [];

  parts.push(`  <text x="${pad}" y="44" font-size="18" font-weight="600" fill="${t.text}">Most used languages</text>`);
  parts.push(
    `  <text x="${W - pad}" y="44" font-size="13" fill="${t.muted}" text-anchor="end">main language of ${fmt(langs.repoCount)} public repositories</text>`,
  );

  parts.push(`  <defs><clipPath id="bar"><rect x="${pad}" y="64" width="${inner}" height="12" rx="6"/></clipPath></defs>`);
  parts.push(`  <g clip-path="url(#bar)">`);
  let x = pad;
  langs.items.forEach((l, i) => {
    const w = i === langs.items.length - 1 ? pad + inner - x : (l.count / langs.repoCount) * inner;
    parts.push(`    <rect x="${x.toFixed(2)}" y="64" width="${Math.max(0, w).toFixed(2)}" height="12" fill="${l.color}"/>`);
    x += w;
  });
  parts.push(`  </g>`);

  const colW = inner / cols;
  langs.items.forEach((l, i) => {
    const cx = pad + (i % cols) * colW;
    const cy = 110 + Math.floor(i / cols) * 28;
    parts.push(`  <circle cx="${cx + 6}" cy="${cy - 4}" r="6" fill="${l.color}"/>`);
    parts.push(
      `  <text x="${cx + 18}" y="${cy}" font-size="13" fill="${t.text}">${escapeXml(l.name)}<tspan fill="${t.muted}"> ${l.percent.toFixed(1)}%</tspan></text>`,
    );
  });

  return frame(W, H, t, "Most used languages", parts.join("\n"));
}

/**
 * Card for one repository, in the spirit of GitHub's pinned repositories.
 * repo: { title, description, language, languageColor, stars, period, homepage }
 */
export function renderRepoCard(repo, t) {
  const W = 410;
  const H = 172;
  const pad = 20;
  const parts = [];

  parts.push(`  <path transform="translate(${pad} 22)" fill="${t.muted}" d="${ICON_REPO}"/>`);
  parts.push(`  <text x="${pad + 24}" y="35" font-size="15" font-weight="600" fill="${t.accent}">${escapeXml(repo.title)}</text>`);

  if (repo.homepage) {
    const label = "live site";
    const pw = textWidth(label, 11) + 18;
    const px = W - pad - pw;
    parts.push(`  <rect x="${px}" y="20" width="${pw}" height="20" rx="10" fill="none" stroke="${t.accent}"/>`);
    parts.push(`  <text x="${px + pw / 2}" y="34" font-size="11" font-weight="600" fill="${t.accent}" text-anchor="middle">${label}</text>`);
  }

  wrapText(repo.description, 54, 4).forEach((line, i) => {
    parts.push(`  <text x="${pad}" y="${64 + i * 19}" font-size="13" fill="${t.muted}">${escapeXml(line)}</text>`);
  });

  const y = 152;
  let x = pad;
  if (repo.language) {
    parts.push(`  <circle cx="${x + 6}" cy="${y - 4}" r="6" fill="${repo.languageColor ?? t.muted}"/>`);
    parts.push(`  <text x="${x + 18}" y="${y}" font-size="12" fill="${t.text}">${escapeXml(repo.language)}</text>`);
    x += 18 + textWidth(repo.language, 12) + 18;
  }
  parts.push(`  <path transform="translate(${x} ${y - 12})" fill="${t.muted}" d="${ICON_STAR}"/>`);
  parts.push(`  <text x="${x + 20}" y="${y}" font-size="12" fill="${t.muted}">${fmt(repo.stars)}</text>`);
  parts.push(`  <text x="${W - pad}" y="${y}" font-size="12" fill="${t.muted}" text-anchor="end">${escapeXml(repo.period)}</text>`);

  return frame(W, H, t, repo.title, parts.join("\n"));
}
