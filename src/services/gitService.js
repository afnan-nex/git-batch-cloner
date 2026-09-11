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
  return new Promise(async (resolve, reject) => {
    let finished = false;
    let tempArchive = null;

    const cleanupAndFinish = async (err) => {
      if (finished) return;
      finished = true;
      if (tempArchive) {
        try { await fs.promises.unlink(tempArchive); } catch {}
      }
      if (err) reject(err);
      else resolve();
    };

    try {
      const resolvedDest = expandPath(destPath);
      await fs.promises.mkdir(resolvedDest, { recursive: true });

      // Download repository snapshot via curl
      const archiveUrl = `https://github.com/${repoFullName}/archive/HEAD.tar.gz`;
      tempArchive = path.join(
        os.tmpdir(),
        `gbc_${Date.now()}_${Math.random().toString(36).substring(7)}.tar.gz`
      );

      const curlArgs = [
        '-sL',
        '--fail',
        '--connect-timeout', '15',
        '-m', '180',
        '-o', tempArchive
      ];
      if (token) {
        curlArgs.push('-H', `Authorization: token ${token}`);
      }
      curlArgs.push(archiveUrl);

      if (onProgress) onProgress(`[cURL] Downloading archive for ${repoFullName}...`);

      const curlProc = spawn('curl', curlArgs, { shell: process.platform === 'win32' });
      let curlErr = '';

      const curlTimeout = setTimeout(() => {
        try { curlProc.kill('SIGKILL'); } catch {}
        cleanupAndFinish(new Error(`cURL download timed out for ${repoFullName}`));
      }, 185000);

      curlProc.stderr.on('data', d => { curlErr += d.toString(); });
      curlProc.on('error', (err) => {
        clearTimeout(curlTimeout);
        cleanupAndFinish(new Error(`cURL execution error: ${err.message}`));
      });

      curlProc.on('close', (code) => {
        clearTimeout(curlTimeout);
        if (finished) return;

        if (code !== 0) {
          return cleanupAndFinish(new Error(`cURL download failed (code ${code}): ${curlErr.trim() || 'Archive unavailable or empty'}`));
        }

        if (onProgress) onProgress(`[cURL] Extracting ${repoFullName}...`);

        const tarArgs = ['-xzf', tempArchive, '-C', resolvedDest, '--strip-components=1'];
        const tarProc = spawn('tar', tarArgs, { shell: process.platform === 'win32' });
        let tarErr = '';

        const tarTimeout = setTimeout(() => {
          try { tarProc.kill('SIGKILL'); } catch {}
          cleanupAndFinish(new Error(`tar extraction timed out for ${repoFullName}`));
        }, 60000);

        tarProc.stderr.on('data', d => { tarErr += d.toString(); });
        tarProc.on('error', (err) => {
          clearTimeout(tarTimeout);
          cleanupAndFinish(new Error(`tar extraction error: ${err.message}`));
        });

        tarProc.on('close', (tarCode) => {
          clearTimeout(tarTimeout);
          if (finished) return;

          if (tarCode !== 0) {
            return cleanupAndFinish(new Error(`tar extraction failed (code ${tarCode}): ${tarErr.trim()}`));
          }

          // Initialize git working copy and attach remote if git is available
          try {
            const gitInit = spawn('git', ['init'], { cwd: resolvedDest, shell: process.platform === 'win32' });
            const gitInitTimeout = setTimeout(() => {
              try { gitInit.kill('SIGKILL'); } catch {}
              cleanupAndFinish();
            }, 10000);

            gitInit.on('close', (gCode) => {
              clearTimeout(gitInitTimeout);
              if (gCode === 0) {
                const remoteUrl = `https://github.com/${repoFullName}.git`;
                const gitRemote = spawn('git', ['remote', 'add', 'origin', remoteUrl], { cwd: resolvedDest, shell: process.platform === 'win32' });
                const remoteTimeout = setTimeout(() => {
                  try { gitRemote.kill('SIGKILL'); } catch {}
                  cleanupAndFinish();
                }, 10000);

                gitRemote.on('close', () => {
                  clearTimeout(remoteTimeout);
                  cleanupAndFinish();
                });
                gitRemote.on('error', () => {
                  clearTimeout(remoteTimeout);
                  cleanupAndFinish();
                });
              } else {
                cleanupAndFinish();
              }
            });
            gitInit.on('error', () => {
              clearTimeout(gitInitTimeout);
              cleanupAndFinish();
            });
          } catch {
            cleanupAndFinish();
          }
        });
      });
    } catch (e) {
      cleanupAndFinish(e);
    }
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
  return new Promise(async (resolve, reject) => {
    let cloneUrl = repoUrl;
    let finished = false;

    const finish = (err) => {
      if (finished) return;
      finished = true;
      if (err) reject(err);
      else resolve();
    };

    try {
      // Inject token for private repos: https://token@github.com/...
      if (token && repoUrl.startsWith('https://github.com/')) {
        cloneUrl = repoUrl.replace('https://github.com/', `https://${token}@github.com/`);
      }

      const resolvedDest = expandPath(destPath);
      const parentDir = path.dirname(resolvedDest);
      await fs.promises.mkdir(parentDir, { recursive: true });

      const args = ['clone', '--progress', cloneUrl, resolvedDest];
      const proc = spawn('git', args, { shell: process.platform === 'win32', env: { ...process.env } });

      let stderr = '';
      let stdout = '';
      let lastProgressTime = 0;

      const gitTimeout = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch {}
        finish(new Error(`Git clone timed out after 10 minutes for ${repoUrl}`));
      }, 600000);

      proc.stdout.on('data', (data) => {
        const line = data.toString();
        stdout += line;
        const now = Date.now();
        if (onProgress && now - lastProgressTime > 120) {
          lastProgressTime = now;
          onProgress(line.trim());
        }
      });

      proc.stderr.on('data', (data) => {
        const line = data.toString();
        stderr += line;
        const now = Date.now();
        if (onProgress && now - lastProgressTime > 120) {
          lastProgressTime = now;
          onProgress(line.trim());
        }
      });

      proc.on('error', (err) => {
        clearTimeout(gitTimeout);
        finish(new Error(`Failed to start git: ${err.message}`));
      });

      proc.on('close', (code) => {
        clearTimeout(gitTimeout);
        if (code === 0) {
          finish();
        } else {
          const sanitized = stderr.replace(/https:\/\/[^@]+@/g, 'https://***@');
          finish(new Error(`git clone failed (exit ${code}): ${sanitized.substring(0, 500)}`));
        }
      });
    } catch (e) {
      finish(e);
    }
  });
}

/**
 * Recursively delete a directory, asynchronously without blocking the main event loop.
 */
async function removeDirectory(dirPath) {
  const resolved = path.resolve(expandPath(dirPath));
  const home = path.resolve(os.homedir());
  const root = path.resolve('/');
  if (resolved === root || resolved === home) {
    throw new Error(`Safety check failed: cannot remove root or home directory (${resolved})`);
  }
  try {
    await fs.promises.access(resolved);
  } catch {
    return; // Directory does not exist
  }
  await fs.promises.rm(resolved, { recursive: true, force: true });
}

/**
 * Check whether a directory exists and is non-empty asynchronously.
 */
async function directoryExists(dirPath) {
  try {
    const resolved = expandPath(dirPath);
    const stat = await fs.promises.stat(resolved);
    if (!stat.isDirectory()) return false;
    const entries = await fs.promises.readdir(resolved);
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
