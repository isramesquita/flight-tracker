import type { GitHubSettings } from '../types';

const STORAGE_KEY = 'flight-tracker-gh-settings';

export function loadGitHubSettings(): GitHubSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { owner: '', repo: '', branch: 'main', token: '' };
    const parsed = JSON.parse(raw) as Partial<GitHubSettings>;
    return {
      owner: parsed.owner || '',
      repo: parsed.repo || '',
      branch: parsed.branch || 'main',
      token: parsed.token || '',
    };
  } catch {
    return { owner: '', repo: '', branch: 'main', token: '' };
  }
}

export function saveGitHubSettings(settings: GitHubSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function isGitHubReady(s: GitHubSettings): boolean {
  return Boolean(s.owner.trim() && s.repo.trim() && s.token.trim());
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/**
 * Grava um arquivo JSON diretamente no repositório GitHub usando fine-grained PAT salvo no celular.
 */
export async function commitJsonToRepo(
  settings: GitHubSettings,
  filePath: string,
  data: unknown,
  message: string
): Promise<void> {
  if (!isGitHubReady(settings)) {
    throw new Error('Configure owner, repo e token na aba Aeroportos.');
  }

  const base = `https://api.github.com/repos/${settings.owner.trim()}/${settings.repo.trim()}/contents/${filePath}`;
  const headers = {
    Authorization: `Bearer ${settings.token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  let sha: string | undefined;
  const getRes = await fetch(`${base}?ref=${encodeURIComponent(settings.branch || 'main')}`, {
    headers,
  });
  if (getRes.ok) {
    const meta = (await getRes.json()) as { sha?: string };
    sha = meta.sha;
  } else if (getRes.status !== 404) {
    throw new Error(`Erro ao ler ${filePath} (HTTP ${getRes.status}).`);
  }

  const body = {
    message,
    content: utf8ToBase64(`${JSON.stringify(data, null, 2)}\n`),
    branch: settings.branch || 'main',
    ...(sha ? { sha } : {}),
  };

  const putRes = await fetch(base, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body),
  });
  if (!putRes.ok) {
    const txt = await putRes.text().catch(() => '');
    throw new Error(`Falha ao salvar ${filePath} (HTTP ${putRes.status}): ${txt.slice(0, 120)}`);
  }
}

/**
 * Dispara um workflow_dispatch no GitHub Actions (ex.: scan-short.yml ou scan-long.yml).
 */
export async function triggerWorkflow(
  settings: GitHubSettings,
  workflowFile: 'scan-short.yml' | 'scan-long.yml'
): Promise<void> {
  if (!isGitHubReady(settings)) {
    throw new Error('Configure owner, repo e token na aba Aeroportos.');
  }
  const url = `https://api.github.com/repos/${settings.owner.trim()}/${settings.repo.trim()}/actions/workflows/${workflowFile}/dispatches`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.token.trim()}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: settings.branch || 'main' }),
  });
  if (!res.ok) {
    throw new Error(`Falha ao disparar ${workflowFile} (HTTP ${res.status}).`);
  }
}
