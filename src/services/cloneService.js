'use strict';

const path = require('path');
const { fetchUserRepos, fetchSingleRepo } = require('./githubService');
const { checkGitAvailable, checkCurlAvailable, cloneRepo, cloneWithCurl, removeDirectory, directoryExists } = require('./gitService');
const {
  addLog, isRepoCloned, markRepoCloned, setRepositoryLastChecked,
  getSetting, setSetting, getEnabledRepositories, updateRepository
} = require('../database/repositories');
const { sanitizeFsName, expandPath, getDefaultCloneDirectory } = require('../utils/helpers');
const notificationService = require('./notificationService');

let _isRunning = false;

function isRunning() {
  return _isRunning;
}

/**
 * Main clone job — processes all enabled repositories.
 * Returns a summary: { cloned, skipped, failed, errors }
 */
async function runCloneJob(progressCallback) {
  if (_isRunning) {
    throw new Error('A clone operation is already running. Please wait until it finishes.');
  }

  _isRunning = true;

  const summary = { cloned: 0, skipped: 0, failed: 0, errors: [] };

  try {
    const cloneMethod = getSetting('clone_method') || 'curl';
    const gitCheck = await checkGitAvailable();
    const curlCheck = await checkCurlAvailable();

    if (cloneMethod === 'git' && !gitCheck.available) {
      _isRunning = false;
      throw new Error('GIT_NOT_FOUND');
    }
    if (cloneMethod === 'curl' && !curlCheck.available && !gitCheck.available) {
      _isRunning = false;
      throw new Error('CURL_AND_GIT_NOT_FOUND');
    }

    const token = getSetting('github_token') || '';
    const baseDir = expandPath(getSetting('clone_directory') || getDefaultCloneDirectory());
    const entries = getEnabledRepositories();

    if (entries.length === 0) {
      _isRunning = false;
      return { ...summary, message: 'No enabled repositories configured.' };
    }

    if (progressCallback) progressCallback({ type: 'start', total: entries.length });

    for (const entry of entries) {
      try {
        await processEntry(entry, token, baseDir, summary, progressCallback);
      } catch (err) {
        summary.failed++;
        summary.errors.push({ source: entry.source, error: err.message });
        addLog({
          repositoryId: entry.id,
          repositoryName: entry.source,
          action: 'check',
          status: 'failed',
          message: err.message
        });
        if (progressCallback) progressCallback({ type: 'error', source: entry.source, error: err.message });
      }

      setRepositoryLastChecked(entry.id);
      // Yield to the event loop between entries to keep UI and compositor responsive
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    // Persist all DB logs and records from this clone run
    try {
      const { persist } = require('../database/database');
      persist();
    } catch {}

    // Update last check time
    const now = new Date().toISOString();
    const intervalMs = parseInt(getSetting('check_interval_ms') || String(60 * 60 * 1000));
    const next = new Date(Date.now() + intervalMs).toISOString();
    setSetting('last_check_time', now);
    setSetting('next_check_time', next);

    if (progressCallback) progressCallback({ type: 'done', summary });

    notificationService.showCloneSummary(summary);

    return summary;
  } finally {
    _isRunning = false;
  }
}

async function processEntry(entry, token, baseDir, summary, progressCallback) {
  const { id, type, username, repository_name } = entry;
  const overwriteExisting = getSetting('overwrite_existing') !== '0';

  if (type === 'repo') {
    // Single repository entry
    const repoFullName = `${username}/${repository_name}`;
    const repoUrl = `https://github.com/${repoFullName}.git`;
    const destPath = path.join(baseDir, sanitizeFsName(username), sanitizeFsName(repository_name));

    const alreadyCloned = isRepoCloned(id, repoFullName);
    const fsExists = await directoryExists(destPath);

    if (fsExists) {
      if (!overwriteExisting) {
        summary.skipped++;
        addLog({ repositoryId: id, repositoryName: repoFullName, repositoryUrl: repoUrl, action: 'check', status: 'skipped', message: 'Target directory already exists (overwrite disabled)' });
        if (progressCallback) progressCallback({ type: 'skip', repo: repoFullName });
        return;
      } else {
        // Overwrite enabled: clean destination before re-cloning
        await removeDirectory(destPath);
      }
    } else if (alreadyCloned) {
      addLog({ repositoryId: id, repositoryName: repoFullName, repositoryUrl: repoUrl, action: 'clone', status: 'info', message: 'Previously cloned but directory missing — re-cloning' });
    }

    await performClone(id, repoFullName, repoUrl, destPath, token, summary, progressCallback);

  } else {
    // User entry — fetch all repos
    if (progressCallback) progressCallback({ type: 'fetching', source: username });

    const repos = await fetchUserRepos(username, token);
    updateRepository(id, { status: 'active' });

    for (const repo of repos) {
      const repoFullName = repo.full_name;
      const repoUrl = repo.clone_url;
      const destPath = path.join(baseDir, sanitizeFsName(username), sanitizeFsName(repo.name));

      const alreadyCloned = isRepoCloned(id, repoFullName);
      const fsExists = await directoryExists(destPath);

      if (fsExists) {
        if (!overwriteExisting) {
          summary.skipped++;
          if (progressCallback) progressCallback({ type: 'skip', repo: repoFullName });
          await new Promise(resolve => setTimeout(resolve, 20));
          continue;
        } else {
          // Overwrite enabled
          await removeDirectory(destPath);
        }
      } else if (alreadyCloned) {
        // Repo was marked cloned but not on disk
      }

      try {
        await performClone(id, repoFullName, repoUrl, destPath, token, summary, progressCallback);
      } catch (err) {
        summary.failed++;
        addLog({ repositoryId: id, repositoryName: repoFullName, repositoryUrl: repoUrl, action: 'clone', status: 'failed', message: err.message });
        if (progressCallback) progressCallback({ type: 'error', repo: repoFullName, error: err.message });
      }

      // Yield properly to event loop between repos to process Wayland pings and UI events
      await new Promise(resolve => setTimeout(resolve, 80));
    }
  }
}

async function performClone(repoId, repoFullName, repoUrl, destPath, token, summary, progressCallback) {
  if (progressCallback) progressCallback({ type: 'cloning', repo: repoFullName });

  const cloneMethod = getSetting('clone_method') || 'curl';
  let clonedSuccessfully = false;

  if (cloneMethod === 'curl') {
    try {
      await cloneWithCurl(repoFullName, destPath, token, (line) => {
        if (progressCallback) progressCallback({ type: 'progress', repo: repoFullName, line });
      });
      clonedSuccessfully = true;
    } catch (curlErr) {
      if (progressCallback) {
        progressCallback({
          type: 'progress',
          repo: repoFullName,
          line: `[Notice] cURL snapshot failed (${curlErr.message}), falling back to Git clone...`
        });
      }
      try {
        await cloneRepo(repoUrl, destPath, token, (line) => {
          if (progressCallback) progressCallback({ type: 'progress', repo: repoFullName, line });
        });
        clonedSuccessfully = true;
      } catch (gitErr) {
        throw new Error(`cURL snapshot failed (${curlErr.message}) and Git clone failed: ${gitErr.message}`);
      }
    }
  } else {
    // git method chosen
    try {
      await cloneRepo(repoUrl, destPath, token, (line) => {
        if (progressCallback) progressCallback({ type: 'progress', repo: repoFullName, line });
      });
      clonedSuccessfully = true;
    } catch (gitErr) {
      if (progressCallback) {
        progressCallback({
          type: 'progress',
          repo: repoFullName,
          line: `[Notice] Git clone failed (${gitErr.message}), attempting cURL snapshot fallback...`
        });
      }
      try {
        await cloneWithCurl(repoFullName, destPath, token, (line) => {
          if (progressCallback) progressCallback({ type: 'progress', repo: repoFullName, line });
        });
        clonedSuccessfully = true;
      } catch (curlErr) {
        throw new Error(`Git clone failed (${gitErr.message}) and cURL fallback failed: ${curlErr.message}`);
      }
    }
  }

  if (clonedSuccessfully) {
    markRepoCloned(repoId, repoFullName, destPath);
    summary.cloned++;

    addLog({
      repositoryId: repoId,
      repositoryName: repoFullName,
      repositoryUrl: repoUrl,
      action: 'clone',
      status: 'success',
      message: `Cloned to ${destPath}`
    });

    if (progressCallback) progressCallback({ type: 'cloned', repo: repoFullName, destPath });
  }
}

/**
 * Overwrite-clone: delete existing dir then clone fresh.
 */
async function overwriteClone(entry, repoFullName, repoUrl, destPath, token) {
  if (_isRunning) throw new Error('A clone operation is already running.');
  _isRunning = true;

  try {
    const cloneMethod = getSetting('clone_method') || 'curl';
    await removeDirectory(destPath);

    if (cloneMethod === 'curl') {
      try {
        await cloneWithCurl(repoFullName, destPath, token, null);
      } catch (curlErr) {
        await cloneRepo(repoUrl, destPath, token, null);
      }
    } else {
      try {
        await cloneRepo(repoUrl, destPath, token, null);
      } catch (gitErr) {
        await cloneWithCurl(repoFullName, destPath, token, null);
      }
    }

    markRepoCloned(entry.id, repoFullName, destPath);
    addLog({
      repositoryId: entry.id,
      repositoryName: repoFullName,
      repositoryUrl: repoUrl,
      action: 'overwrite',
      status: 'success',
      message: `Overwritten and re-cloned to ${destPath}`
    });

    return { success: true };
  } finally {
    _isRunning = false;
  }
}

module.exports = { runCloneJob, overwriteClone, isRunning };
