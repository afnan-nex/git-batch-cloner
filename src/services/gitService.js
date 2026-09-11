'use strict';

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { expandPath } = require('../utils/helpers');

/**
 * Check whether Git is available in PATH.
 * Resolves with { available: true, version } or { available: false, error }.
 */
function checkGitAvailable() {
  return new Promise((resolve) => {
    const proc = spawn('git', ['--version'], { shell: process.platform === 'win32' });
    let output = '';
    proc.stdout.on('data', d => (output += d.toString()));
    proc.on('error', () => resolve({ available: false, error: 'Git not found in PATH' }));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ available: true, version: output.trim() });
      } else {
        resolve({ available: false, error: 'git --version exited with non-zero code' });
      }
    });
    setTimeout(() => { proc.kill(); resolve({ available: false, error: 'git --version timed out' }); }, 8000);
  });
}

/**
 * Check whether cURL is available in PATH.
 */
function checkCurlAvailable() {
  return new Promise((resolve) => {
    const proc = spawn('curl', ['--version'], { shell: process.platform === 'win32' });
    let output = '';
    proc.stdout.on('data', d => (output += d.toString()));
    proc.on('error', () => resolve({ available: false, error: 'cURL not found in PATH' }));
    proc.on('close', (code) => {
      if (code === 0) {
        resolve({ available: true, version: output.split('\n')[0].trim() });
      } else {
        resolve({ available: false, error: 'curl --version exited with non-zero code' });
      }
    });
    setTimeout(() => { proc.kill(); resolve({ available: false, error: 'curl timed out' }); }, 5000);
  });
}

/**
 * Clone/download repository using cURL archive download and tar extraction.
 * Skips git network protocol overhead and avoids API rate limits.
 * @param {string} repoFullName - 'username/reponame'
 * @param {string} destPath - Absolute destination directory
 * @param {string|null} token - Optional GitHub token
 * @param {function} onProgress - Progress callback
 * @returns {Promise<void>}
 */
function cloneWithCurl(repoFullName, destPath, token, onProgress) {
  return new Promise((resolve, reject) => {
    const resolvedDest = expandPath(destPath);
    fs.mkdirSync(resolvedDest, { recursive: true });

    // Download repository snapshot via curl
    const archiveUrl = `https://github.com/${repoFullName}/archive/HEAD.tar.gz`;
    const tempArchive = path.join(
      os.tmpdir(),
      `gbc_${Date.now()}_${Math.random().toString(36).substring(7)}.tar.gz`
    );

    const curlArgs = ['-sL', '--fail', '-o', tempArchive];
    if (token) {
      curlArgs.push('-H', `Authorization: token ${token}`);
    }
    curlArgs.push(archiveUrl);

    if (onProgress) onProgress(`[cURL] Downloading archive for ${repoFullName}...`);

    const curlProc = spawn('curl', curlArgs, { shell: process.platform === 'win32' });
    let curlErr = '';

    curlProc.stderr.on('data', d => { curlErr += d.toString(); });
    curlProc.on('error', (err) => {
      reject(new Error(`cURL execution error: ${err.message}`));
    });

    curlProc.on('close', (code) => {
      if (code !== 0) {
        try { if (fs.existsSync(tempArchive)) fs.unlinkSync(tempArchive); } catch {}
        return reject(new Error(`cURL download failed (code ${code}): ${curlErr.trim() || 'Archive unavailable or empty'}`));
      }

      if (onProgress) onProgress(`[cURL] Extracting ${repoFullName}...`);

      const tarArgs = ['-xzf', tempArchive, '-C', resolvedDest, '--strip-components=1'];
      const tarProc = spawn('tar', tarArgs, { shell: process.platform === 'win32' });
      let tarErr = '';

      tarProc.stderr.on('data', d => { tarErr += d.toString(); });
      tarProc.on('error', (err) => {
        try { if (fs.existsSync(tempArchive)) fs.unlinkSync(tempArchive); } catch {}
        reject(new Error(`tar extraction error: ${err.message}`));
      });

      tarProc.on('close', (tarCode) => {
        try { if (fs.existsSync(tempArchive)) fs.unlinkSync(tempArchive); } catch {}

        if (tarCode !== 0) {
          return reject(new Error(`tar extraction failed (code ${tarCode}): ${tarErr.trim()}`));
        }

        // Initialize git working copy and attach remote if git is available
        try {
          const gitInit = spawn('git', ['init'], { cwd: resolvedDest, shell: process.platform === 'win32' });
          gitInit.on('close', (gCode) => {
            if (gCode === 0) {
              const remoteUrl = `https://github.com/${repoFullName}.git`;
              const gitRemote = spawn('git', ['remote', 'add', 'origin', remoteUrl], { cwd: resolvedDest, shell: process.platform === 'win32' });
              gitRemote.on('close', () => resolve());
              gitRemote.on('error', () => resolve());
            } else {
              resolve();
            }
          });
          gitInit.on('error', () => resolve());
        } catch {
          resolve();
        }
      });
    });
  });
}

/**
 * Clone a repository using git.
 * @param {string} repoUrl - HTTPS clone URL
 * @param {string} destPath - Absolute destination directory
 * @param {string|null} token - GitHub token for private repos
 * @param {function} onProgress - Called with progress lines
 * @returns {Promise<void>}
 */
function cloneRepo(repoUrl, destPath, token, onProgress) {
  return new Promise((resolve, reject) => {
    let cloneUrl = repoUrl;

    // Inject token for private repos: https://token@github.com/...
    if (token && repoUrl.startsWith('https://github.com/')) {
      cloneUrl = repoUrl.replace('https://github.com/', `https://${token}@github.com/`);
    }

    const resolvedDest = expandPath(destPath);

    // Ensure parent directory exists
    const parentDir = path.dirname(resolvedDest);
    fs.mkdirSync(parentDir, { recursive: true });

    const args = ['clone', '--progress', cloneUrl, resolvedDest];
    const proc = spawn('git', args, { shell: process.platform === 'win32', env: { ...process.env } });

    let stderr = '';
    let stdout = '';
    let lastProgressTime = 0;

    proc.stdout.on('data', (data) => {
      const line = data.toString();
      stdout += line;
      const now = Date.now();
      if (onProgress && now - lastProgressTime > 80) {
        lastProgressTime = now;
        onProgress(line.trim());
      }
    });

    proc.stderr.on('data', (data) => {
      // git clone sends progress to stderr
      const line = data.toString();
      stderr += line;
      const now = Date.now();
      if (onProgress && now - lastProgressTime > 80) {
        lastProgressTime = now;
        onProgress(line.trim());
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to start git: ${err.message}`));
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        // Sanitize token from error messages
        const sanitized = stderr.replace(/https:\/\/[^@]+@/g, 'https://***@');
        reject(new Error(`git clone failed (exit ${code}): ${sanitized.substring(0, 500)}`));
      }
    });
  });
}

/**
 * Recursively delete a directory, handling read-only files (common in .git/).
 */
function removeDirectory(dirPath) {
  return new Promise((resolve, reject) => {
    try {
      const resolved = path.resolve(expandPath(dirPath));
      const home = path.resolve(os.homedir());
      const root = path.resolve('/');
      if (resolved === root || resolved === home) {
        return reject(new Error(`Safety check failed: cannot remove root or home directory (${resolved})`));
      }
      if (!fs.existsSync(resolved)) {
        return resolve();
      }
      // Node 16+ has fs.rmSync with force+recursive
      fs.rmSync(resolved, { recursive: true, force: true });
      resolve();
    } catch (err) {
      reject(new Error(`Failed to remove directory: ${err.message}`));
    }
  });
}

/**
 * Check whether a directory exists and is non-empty.
 */
function directoryExists(dirPath) {
  try {
    const resolved = expandPath(dirPath);
    const stat = fs.statSync(resolved);
    if (!stat.isDirectory()) return false;
    const entries = fs.readdirSync(resolved);
    return entries.length > 0;
  } catch {
    return false;
  }
}

module.exports = {
  checkGitAvailable,
  checkCurlAvailable,
  cloneRepo,
  cloneWithCurl,
  removeDirectory,
  directoryExists
};
