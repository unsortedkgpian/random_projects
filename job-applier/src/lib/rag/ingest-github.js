// GitHub ingestion: list a user's repos and pull each README.
const API = 'https://api.github.com';

function ghHeaders(token) {
  const h = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export async function fetchRepos({ username, token, includeForks = false }) {
  if (!username) throw new Error('GitHub username not set');
  const repos = [];
  for (let page = 1; page <= 10; page++) {
    const url = `${API}/users/${encodeURIComponent(username)}/repos?per_page=100&sort=pushed&page=${page}`;
    const res = await fetch(url, { headers: ghHeaders(token) });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`GitHub ${res.status}: ${(t || res.statusText).slice(0, 200)}`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const r of batch) {
      if (r.fork && !includeForks) continue;
      if (r.archived) continue;
      repos.push(r);
    }
    if (batch.length < 100) break;
  }
  return repos;
}

export async function fetchReadme({ owner, repo, token }) {
  try {
    const res = await fetch(`${API}/repos/${owner}/${repo}/readme`, {
      headers: { ...ghHeaders(token), Accept: 'application/vnd.github.raw' },
    });
    if (!res.ok) return '';
    return (await res.text()).slice(0, 12000);
  } catch {
    return '';
  }
}

// A compact, retrieval-friendly summary of a repo (the "live project" card).
export function repoSummaryText(repo) {
  const topics = (repo.topics || []).join(', ');
  return [
    `Project: ${repo.name}`,
    repo.description ? `Description: ${repo.description}` : '',
    repo.language ? `Primary language: ${repo.language}` : '',
    topics ? `Topics: ${topics}` : '',
    repo.homepage ? `Live URL: ${repo.homepage}` : '',
    `Repository: ${repo.html_url}`,
    repo.stargazers_count ? `Stars: ${repo.stargazers_count}` : '',
    `Last updated: ${repo.pushed_at}`,
  ].filter(Boolean).join('\n');
}
