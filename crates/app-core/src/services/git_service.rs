use crate::error::{AppError, AppResult};
use crate::models::ToolAvailability;
use crate::utils::{expand_path, user_home_dir};
use flate2::read::GzDecoder;
use reqwest::header::{AUTHORIZATION, USER_AGENT};
use reqwest::Client;
use std::io::Cursor;
use std::path::{Component, Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tar::Archive;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

/// Check whether `git` is available in PATH.
pub async fn check_git_available() -> ToolAvailability {
    check_tool_version("git", "--version", 8).await
}

/// Check whether `curl` is available in PATH (and note built-in Rust HTTP archive engine is always ready).
pub async fn check_curl_available() -> ToolAvailability {
    let cli = check_tool_version("curl", "--version", 5).await;
    if cli.available {
        cli
    } else {
        ToolAvailability {
            available: true,
            version: Some("Built-in Rust HTTP/Tar Archive Engine".into()),
            error: None,
        }
    }
}

async fn check_tool_version(bin: &str, arg: &str, timeout_secs: u64) -> ToolAvailability {
    let mut cmd = Command::new(bin);
    cmd.arg(arg).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let fut = cmd.output();
    match tokio::time::timeout(Duration::from_secs(timeout_secs), fut).await {
        Ok(Ok(out)) if out.status.success() => {
            let text = String::from_utf8_lossy(&out.stdout);
            let first_line = text.lines().next().unwrap_or("").trim().to_string();
            ToolAvailability {
                available: true,
                version: Some(first_line),
                error: None,
            }
        }
        Ok(Ok(_)) => ToolAvailability {
            available: false,
            version: None,
            error: Some(format!("{bin} {arg} exited with non-zero code")),
        },
        Ok(Err(_)) => ToolAvailability {
            available: false,
            version: None,
            error: Some(format!("{bin} not found in PATH")),
        },
        Err(_) => ToolAvailability {
            available: false,
            version: None,
            error: Some(format!("{bin} {arg} timed out")),
        },
    }
}

/// Download repository snapshot archive via HTTPS and extract in pure Rust (`reqwest` + `flate2` + `tar`),
/// then initialize a git working copy with `origin` remote if `git` is available.
pub async fn clone_with_archive<F>(
    repo_full_name: &str,
    dest_path: &Path,
    token: Option<&str>,
    mut on_progress: F,
) -> AppResult<()>
where
    F: FnMut(String) + Send,
{
    tokio::fs::create_dir_all(dest_path).await?;
    on_progress(format!(
        "[Archive] Downloading snapshot for {repo_full_name}..."
    ));

    let archive_url = format!("https://github.com/{repo_full_name}/archive/HEAD.tar.gz");
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(180))
        .build()?;

    let mut req = client
        .get(&archive_url)
        .header(USER_AGENT, "GitBatchCloner/1.1");
    if let Some(t) = token.filter(|t| !t.trim().is_empty()) {
        req = req.header(AUTHORIZATION, format!("token {}", t.trim()));
    }

    let resp = req.send().await?;
    if !resp.status().is_success() {
        return Err(AppError::CloneFailed(format!(
            "Archive download failed (HTTP {})",
            resp.status().as_u16()
        )));
    }

    let bytes = resp.bytes().await?;
    on_progress(format!("[Archive] Extracting {repo_full_name}..."));

    let dest_owned = dest_path.to_path_buf();
    tokio::task::spawn_blocking(move || extract_tar_gz_stripped(&bytes, &dest_owned))
        .await
        .map_err(|e| AppError::CloneFailed(format!("Extraction task failed: {e}")))??;

    // Best-effort git init + remote add origin
    let _ = init_git_remote(dest_path, repo_full_name).await;

    Ok(())
}

fn extract_tar_gz_stripped(bytes: &[u8], dest: &Path) -> AppResult<()> {
    let gz = GzDecoder::new(Cursor::new(bytes));
    let mut archive = Archive::new(gz);

    for entry_res in archive.entries()? {
        let mut entry = entry_res?;
        let rel_path = entry.path()?.into_owned();

        // Strip the top-level GitHub archive directory (`repo-branch/...`)
        let mut comps = rel_path.components();
        let _first = comps.next();
        let stripped: PathBuf = comps
            .filter(|c| matches!(c, Component::Normal(_)))
            .collect();

        if stripped.as_os_str().is_empty() {
            continue;
        }

        let target = dest.join(&stripped);
        if entry.header().entry_type().is_dir() {
            std::fs::create_dir_all(&target)?;
        } else if entry.header().entry_type().is_file() {
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)?;
            }
            entry.unpack(&target)?;
        }
    }
    Ok(())
}

async fn init_git_remote(dest_path: &Path, repo_full_name: &str) -> AppResult<()> {
    let mut init_cmd = Command::new("git");
    init_cmd
        .arg("init")
        .current_dir(dest_path)
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        init_cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let init_ok = tokio::time::timeout(Duration::from_secs(10), init_cmd.status())
        .await
        .ok()
        .and_then(|r| r.ok())
        .map(|s| s.success())
        .unwrap_or(false);

    if init_ok {
        let remote_url = format!("https://github.com/{repo_full_name}.git");
        let mut remote_cmd = Command::new("git");
        remote_cmd
            .args(["remote", "add", "origin", &remote_url])
            .current_dir(dest_path)
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(target_os = "windows")]
        {
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            remote_cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let _ = tokio::time::timeout(Duration::from_secs(10), remote_cmd.status()).await;
    }

    Ok(())
}

/// Clone a repository using `git clone --progress`.
pub async fn clone_with_git<F>(
    repo_url: &str,
    dest_path: &Path,
    token: Option<&str>,
    mut on_progress: F,
) -> AppResult<()>
where
    F: FnMut(String) + Send,
{
    let clone_url = match token.filter(|t| !t.trim().is_empty()) {
        Some(t) if repo_url.starts_with("https://github.com/") => repo_url.replacen(
            "https://github.com/",
            &format!("https://{}@github.com/", t.trim()),
            1,
        ),
        _ => repo_url.to_string(),
    };

    if let Some(parent) = dest_path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    let mut cmd = Command::new("git");
    cmd.arg("clone")
        .arg("--progress")
        .arg(&clone_url)
        .arg(dest_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| AppError::CloneFailed(format!("Failed to start git: {e}")))?;

    let stderr_handle = child.stderr.take();
    let mut stderr_lines = Vec::new();

    if let Some(stderr) = stderr_handle {
        let mut reader = BufReader::new(stderr).lines();
        let deadline = tokio::time::Instant::now() + Duration::from_secs(600);

        loop {
            match tokio::time::timeout_at(deadline, reader.next_line()).await {
                Ok(Ok(Some(line))) => {
                    let trimmed = line.trim().to_string();
                    if !trimmed.is_empty() {
                        on_progress(trimmed.clone());
                        if stderr_lines.len() < 20 {
                            stderr_lines.push(trimmed);
                        }
                    }
                }
                Ok(Ok(None)) => break,
                Ok(Err(_)) => break,
                Err(_) => {
                    let _ = child.kill().await;
                    return Err(AppError::CloneFailed(format!(
                        "Git clone timed out after 10 minutes for {repo_url}"
                    )));
                }
            }
        }
    }

    let status = tokio::time::timeout(Duration::from_secs(30), child.wait())
        .await
        .map_err(|_| AppError::CloneFailed("Git process did not exit cleanly".into()))??;

    if status.success() {
        Ok(())
    } else {
        let joined = stderr_lines.join(" | ");
        let sanitized = sanitize_token_from_text(&joined);
        Err(AppError::CloneFailed(format!(
            "git clone failed (exit {}): {}",
            status.code().unwrap_or(-1),
            sanitized.chars().take(500).collect::<String>()
        )))
    }
}

fn sanitize_token_from_text(input: &str) -> String {
    if let Ok(re) = Regex::new(r"https://[^@\s]+@") {
        re.replace_all(input, "https://***@").into_owned()
    } else {
        input.to_string()
    }
}

use regex::Regex;

/// Recursively remove a directory asynchronously, guarding against deleting root or home directories.
pub async fn remove_directory(dir_path: &Path) -> AppResult<()> {
    let resolved = tokio::fs::canonicalize(dir_path)
        .await
        .unwrap_or_else(|_| dir_path.to_path_buf());
    let home = tokio::fs::canonicalize(user_home_dir())
        .await
        .unwrap_or_else(|_| user_home_dir());

    if resolved.parent().is_none() || resolved == home {
        return Err(AppError::SafetyCheck(format!(
            "Cannot remove root or home directory ({})",
            resolved.display()
        )));
    }

    if tokio::fs::try_exists(&resolved).await.unwrap_or(false) {
        tokio::fs::remove_dir_all(&resolved).await?;
    }
    Ok(())
}

/// Check whether a directory exists and contains at least one entry.
pub async fn directory_exists(raw_or_path: &str) -> bool {
    let path = expand_path(raw_or_path);
    directory_exists_path(&path).await
}

pub async fn directory_exists_path(path: &Path) -> bool {
    let Ok(meta) = tokio::fs::metadata(path).await else {
        return false;
    };
    if !meta.is_dir() {
        return false;
    }
    let Ok(mut entries) = tokio::fs::read_dir(path).await else {
        return false;
    };
    entries.next_entry().await.ok().flatten().is_some()
}
