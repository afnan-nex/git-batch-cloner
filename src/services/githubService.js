'use strict';

const https = require('https');

/**
 * Fetch all repositories for a GitHub user/org (paginated).
 * Returns array of repo objects.
 */
async function fetchUserRepos(username, token) {
  const repos = [];
  let page = 1;

  try {
    while (true) {
      const pageRepos = await fetchPage(username, page, token);
      if (!pageRepos || pageRepos.length === 0) break;
      repos.push(...pageRepos);
      if (pageRepos.length < 100) break;
      page++;
    }
    return repos;
  } catch (err) {
    // If rate limit error or 403, fall back to HTML scraping
    if (err.message.includes('rate limit') || err.message.includes('403') || err.message.includes('429')) {
      console.warn(`[GitHub API] Rate limit encountered (${err.message}). Falling back to web scraping for ${username}...`);
      const scraped = await scrapeUserRepos(username);
      if (scraped.length > 0) {
        return scraped;
      }
    }
    throw err;
  }
}

async function scrapeUserRepos(username) {
  const repos = [];
  const seen = new Set();
  let page = 1;

  while (page <= 50) {
    const pageRepos = await scrapeUserReposPage(username, page);
    if (!pageRepos || pageRepos.length === 0) break;

    let newCount = 0;
    for (const r of pageRepos) {
      if (!seen.has(r.full_name)) {
        seen.add(r.full_name);
        repos.push(r);
        newCount++;
      }
    }

    if (newCount === 0 || pageRepos.length < 30) break;
    page++;
    await new Promise(resolve => setTimeout(resolve, 80));
  }

  return repos;
}

function scrapeUserReposPage(username, page) {
  return new Promise((resolve) => {
    const url = `https://github.com/${encodeURIComponent(username)}?tab=repositories&page=${page}`;
    const options = {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    };

    const req = https.get(url, options, (res) => {
      let html = '';
      res.on('data', chunk => (html += chunk));
      res.on('end', () => {
        if (res.statusCode !== 200) {
          return resolve([]);
        }
        const regex = /href="\/([^"\/]+)\/([^"\/]+)"\s+itemprop="name codeRepository"/g;
        const pageRepos = [];
        let match;
        while ((match = regex.exec(html)) !== null) {
          const owner = match[1];
          const name = match[2];
          pageRepos.push({
            name,
            full_name: `${owner}/${name}`,
            clone_url: `https://github.com/${owner}/${name}.git`
          });
        }
        resolve(pageRepos);
      });
    });

    req.on('error', () => resolve([]));
    req.setTimeout(10000, () => { req.destroy(); resolve([]); });
  });
}

function checkRepoWebExists(username, repoName) {
  return new Promise((resolve, reject) => {
    const url = `https://github.com/${encodeURIComponent(username)}/${encodeURIComponent(repoName)}`;
    const req = https.request(url, { method: 'HEAD', headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode === 200) {
        resolve({
          name: repoName,
          full_name: `${username}/${repoName}`,
          clone_url: `https://github.com/${username}/${repoName}.git`
        });
      } else if (res.statusCode === 404) {
        reject(new Error(`Repository "${username}/${repoName}" not found (404)`));
      } else {
        reject(new Error(`GitHub returned HTTP ${res.statusCode}`));
      }
    });
    req.on('error', (err) => reject(new Error(`Network error: ${err.message}`)));
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('Request timed out')); });
    req.end();
  });
}

function fetchPage(username, page, token) {
  return new Promise((resolve, reject) => {
    const path = `/users/${encodeURIComponent(username)}/repos?per_page=100&page=${page}`;
    const options = {
      hostname: 'api.github.com',
      path,
      method: 'GET',
      headers: {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'GitHub-Auto-Cloner/1.0'
      }
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => (body += chunk));
      res.on('end', () => {
        if (res.statusCode === 404) {
          reject(new Error(`User "${username}" not found (404)`));
          return;
        }
        if (res.statusCode === 401) {
          reject(new Error('Invalid GitHub token (401 Unauthorized)'));
          return;
        }
        if (res.statusCode === 403) {
          const retryAfter = res.headers['retry-after'];
          if (retryAfter) {
            reject(new Error(`GitHub API rate limit exceeded. Retry after ${retryAfter} seconds.`));
          } else {
            reject(new Error('GitHub API forbidden (403). Check token permissions or rate limit.'));
          }
          return;
        }
        if (res.statusCode === 429) {
          const retryAfter = res.headers['retry-after'] || '60';
          reject(new Error(`GitHub API rate limit (429). Retry after ${retryAfter} seconds.`));
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`GitHub API error: HTTP ${res.statusCode}`));
          return;
        }
        try {
          const data = JSON.parse(body);
          resolve(data);
        } catch {
          reject(new Error('Failed to parse GitHub API response'));
        }
      });
    });

    req.on('error', (err) => {
      if (err.code === 'ENOTFOUND' || err.code === 'ECONNREFUSED') {
        reject(new Error('No internet connection or GitHub is unreachable'));
      } else {
        reject(new Error(`Network error: ${err.message}`));
      }
    });

    req.setTimeout(15000, () => {
      req.destroy();
      reject(new Error('GitHub API request timed out (15s)'));
    });

    req.end();
  });
}

/**
 * Check if a single repository exists.
 */
async function fetchSingleRepo(username, repoName, token) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.github.com',
      path: `/repos/${encodeURIComponent(username)}/${encodeURIComponent(repoName)}`,
      method: 'GET',
      headers: {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'GitHub-Auto-Cloner/1.0'
      }
    };

    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => (body += chunk));
      res.on('end', () => {
        if (res.statusCode === 404) {
          reject(new Error(`Repository "${username}/${repoName}" not found (404)`));
          return;
        }
        if (res.statusCode === 403 || res.statusCode === 429) {
          return checkRepoWebExists(username, repoName).then(resolve).catch(reject);
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`GitHub API error: HTTP ${res.statusCode}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch {
          reject(new Error('Failed to parse GitHub API response'));
        }
      });
    });

    req.on('error', (err) => reject(new Error(`Network error: ${err.message}`)));
    req.setTimeout(15000, () => { req.destroy(); reject(new Error('Request timed out')); });
    req.end();
  });
}

/**
 * Verify a GitHub token by calling /user.
 */
async function verifyToken(token) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.github.com',
      path: '/user',
      method: 'GET',
      headers: {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'GitHub-Auto-Cloner/1.0',
        'Authorization': `Bearer ${token}`
      }
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => (body += chunk));
      res.on('end', () => {
        if (res.statusCode === 200) {
          try {
            const user = JSON.parse(body);
            resolve({ valid: true, login: user.login });
          } catch {
            resolve({ valid: false, error: 'Could not parse response' });
          }
        } else if (res.statusCode === 401) {
          resolve({ valid: false, error: 'Invalid token (401 Unauthorized)' });
        } else {
          resolve({ valid: false, error: `HTTP ${res.statusCode}` });
        }
      });
    });

    req.on('error', (err) => reject(new Error(`Network error: ${err.message}`)));
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('Request timed out')); });
    req.end();
  });
}

module.exports = { fetchUserRepos, fetchSingleRepo, verifyToken };
