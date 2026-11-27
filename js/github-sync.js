const GitHubSync = (() => {
  const CREDS_KEY = 'move_github_creds_v1';

  function getCreds() {
    try {
      return JSON.parse(localStorage.getItem(CREDS_KEY)) || null;
    } catch {
      return null;
    }
  }

  function saveCreds({ owner, repo, token, branch = 'main' }) {
    localStorage.setItem(CREDS_KEY, JSON.stringify({
      owner: owner.trim(),
      repo: repo.trim(),
      token: token.trim(),
      branch: branch.trim() || 'main'
    }));
  }

  function clearCreds() {
    localStorage.removeItem(CREDS_KEY);
  }

  function encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function decodeBase64Utf8(b64) {
    const clean = b64.replace(/\s/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  async function readJson(path) {
    const creds = getCreds();
    if (!creds || !creds.token) {
      throw new Error('NO_CREDENTIALS');
    }
    const url = `https://api.github.com/repos/${creds.owner}/${creds.repo}/contents/${path}?ref=${encodeURIComponent(creds.branch)}&t=${Date.now()}`;
    const res = await fetch(url, {
      cache: 'no-store',
      headers: {
        'Authorization': `Bearer ${creds.token}`,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    });

    if (res.status === 404) {
      return { data: null, sha: null };
    }
    if (!res.ok) {
      throw new Error(`GitHub GET ${path} failed (${res.status})`);
    }
    const payload = await res.json();
    const parsed = JSON.parse(decodeBase64Utf8(payload.content));
    return { data: parsed, sha: payload.sha };
  }

  async function writeJson(path, data, sha, message) {
    const creds = getCreds();
    if (!creds || !creds.token) {
      throw new Error('NO_CREDENTIALS');
    }
    const url = `https://api.github.com/repos/${creds.owner}/${creds.repo}/contents/${path}`;
    const body = {
      message: message || `Update ${path}`,
      content: encodeBase64Utf8(JSON.stringify(data, null, 2)),
      branch: creds.branch
    };
    if (sha) {
      body.sha = sha;
    }

    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${creds.token}`,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify(body)
    });

    if (res.status === 409 || res.status === 422) {
      const err = new Error('CONFLICT');
      err.code = 409;
      throw err;
    }
    if (!res.ok) {
      throw new Error(`GitHub PUT ${path} failed (${res.status})`);
    }
    return await res.json();
  }

  async function patchWithRetry(path, mutatorFn, commitMessage, maxRetries = 3) {
    let attempt = 0;
    while (attempt < maxRetries) {
      attempt++;
      const { data: freshData, sha } = await readJson(path);
      const updatedData = mutatorFn(freshData);
      try {
        await writeJson(path, updatedData, sha, commitMessage);
        return updatedData;
      } catch (err) {
        if (err.code === 409 && attempt < maxRetries) {
          await new Promise(r => setTimeout(r, 250 * attempt));
          continue;
        }
        throw err;
      }
    }
  }

  return {
    getCreds,
    saveCreds,
    clearCreds,
    readJson,
    writeJson,
    patchWithRetry
  };
})();