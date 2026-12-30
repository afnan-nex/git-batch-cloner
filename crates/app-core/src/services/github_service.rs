use crate::error::{AppError, AppResult};
use crate::models::{GitHubRepo, TokenVerification};
use regex::Regex;
use reqwest::header::{ACCEPT, AUTHORIZATION, USER_AGENT};
use reqwest::{Client, StatusCode};
use serde::Deserialize;
use std::collections::HashSet;
use std::time::Duration;

#[derive(Debug, Deserialize)]
struct ApiRepo {
    name: String,
    full_name: String,
    clone_url: String,
}

#[derive(Debug, Deserialize)]
struct ApiUser {
    login: String,
}

fn build_client() -> AppResult<Client> {
    Ok(Client::builder().timeout(Duration::from_secs(15)).build()?)
}

/// Fetch all repositories for a GitHub user/org (paginated), falling back to HTML scraping on rate limit.
pub async fn fetch_user_repos(username: &str, token: Option<&str>) -> AppResult<Vec<GitHubRepo>> {
    let client = build_client()?;
    let mut repos = Vec::new();
    let mut page = 1u32;

    loop {
        match fetch_user_repos_page(&client, username, page, token).await {
            Ok(page_repos) => {
                let count = page_repos.len();
                if count == 0 {
                    break;
                }
                repos.extend(page_repos);
                if count < 100 {
                    break;
                }
                page += 1;
            }
            Err(AppError::GitHub(msg))
                if msg.contains("rate limit") || msg.contains("403") || msg.contains("429") =>
            {
                tracing::warn!(
                    "GitHub API rate limit encountered ({msg}). Falling back to web scraping for {username}..."
                );
                let scraped = scrape_user_repos(&client, username).await;
                if !scraped.is_empty() {
                    return Ok(scraped);
                }
                return Err(AppError::GitHub(msg));
            }
            Err(e) => return Err(e),
        }
    }

    Ok(repos)
}

async fn fetch_user_repos_page(
    client: &Client,
    username: &str,
    page: u32,
    token: Option<&str>,
) -> AppResult<Vec<GitHubRepo>> {
    let url = format!(
        "https://api.github.com/users/{}/repos?per_page=100&page={}",
        urlencoding_segment(username),
        page
    );
    let mut req = client
        .get(&url)
        .header(ACCEPT, "application/vnd.github.v3+json")
        .header(USER_AGENT, "GitBatchCloner/1.1");

    if let Some(t) = token.filter(|t| !t.trim().is_empty()) {
        req = req.header(AUTHORIZATION, format!("Bearer {}", t.trim()));
    }

    let resp = req.send().await?;
    let status = resp.status();

    if status == StatusCode::NOT_FOUND {
        return Err(AppError::GitHub(format!(
            "User \"{username}\" not found (404)"
        )));
    }
    if status == StatusCode::UNAUTHORIZED {
        return Err(AppError::GitHub(
            "Invalid GitHub token (401 Unauthorized)".into(),
        ));
    }
    if status == StatusCode::FORBIDDEN {
        let retry_after = resp
            .headers()
            .get("retry-after")
            .and_then(|v| v.to_str().ok());
        if let Some(secs) = retry_after {
            return Err(AppError::GitHub(format!(
                "GitHub API rate limit exceeded. Retry after {secs} seconds."
            )));
        }
        return Err(AppError::GitHub(
            "GitHub API forbidden (403). Check token permissions or rate limit.".into(),
        ));
    }
    if status == StatusCode::TOO_MANY_REQUESTS {
        let secs = resp
            .headers()
            .get("retry-after")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("60");
        return Err(AppError::GitHub(format!(
            "GitHub API rate limit (429). Retry after {secs} seconds."
        )));
    }
    if !status.is_success() {
        return Err(AppError::GitHub(format!(
            "GitHub API error: HTTP {}",
            status.as_u16()
        )));
    }

    let items: Vec<ApiRepo> = resp.json().await?;
    Ok(items
        .into_iter()
        .map(|r| GitHubRepo {
            name: r.name,
            full_name: r.full_name,
            clone_url: r.clone_url,
        })
        .collect())
}

async fn scrape_user_repos(client: &Client, username: &str) -> Vec<GitHubRepo> {
    let mut repos = Vec::new();
    let mut seen = HashSet::new();
    let mut page = 1u32;

    let Ok(re) = Regex::new(r#"href="/([^"/]+)/([^"/]+)"\s+itemprop="name codeRepository""#) else {
        return repos;
    };

    while page <= 50 {
        let url = format!(
            "https://github.com/{}?tab=repositories&page={}",
            urlencoding_segment(username),
            page
        );
        let resp = match client
            .get(&url)
            .header(
                USER_AGENT,
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            )
            .send()
            .await
        {
            Ok(r) if r.status().is_success() => r,
            _ => break,
        };

        let Ok(html) = resp.text().await else {
            break;
        };

        let mut page_count = 0usize;
        let mut new_count = 0usize;
        for cap in re.captures_iter(&html) {
            page_count += 1;
            let owner = &cap[1];
            let name = &cap[2];
            let full_name = format!("{owner}/{name}");
            if seen.insert(full_name.clone()) {
                new_count += 1;
                repos.push(GitHubRepo {
                    name: name.to_string(),
                    full_name: full_name.clone(),
                    clone_url: format!("https://github.com/{full_name}.git"),
                });
            }
        }

        if new_count == 0 || page_count < 30 {
            break;
        }
        page += 1;
        tokio::time::sleep(Duration::from_millis(80)).await;
    }

    repos
}

/// Check if a single repository exists.
pub async fn fetch_single_repo(
    username: &str,
    repo_name: &str,
    token: Option<&str>,
) -> AppResult<GitHubRepo> {
    let client = build_client()?;
    let url = format!(
        "https://api.github.com/repos/{}/{}",
        urlencoding_segment(username),
        urlencoding_segment(repo_name)
    );
    let mut req = client
        .get(&url)
        .header(ACCEPT, "application/vnd.github.v3+json")
        .header(USER_AGENT, "GitBatchCloner/1.1");

    if let Some(t) = token.filter(|t| !t.trim().is_empty()) {
        req = req.header(AUTHORIZATION, format!("Bearer {}", t.trim()));
    }

    let resp = req.send().await?;
    let status = resp.status();

    if status == StatusCode::NOT_FOUND {
        return Err(AppError::GitHub(format!(
            "Repository \"{username}/{repo_name}\" not found (404)"
        )));
    }
    if status == StatusCode::FORBIDDEN || status == StatusCode::TOO_MANY_REQUESTS {
        let head_url = format!(
            "https://github.com/{}/{}",
            urlencoding_segment(username),
            urlencoding_segment(repo_name)
        );
        let head_resp = client
            .head(&head_url)
            .header(USER_AGENT, "Mozilla/5.0")
            .send()
            .await?;
        if head_resp.status().is_success() {
            let full_name = format!("{username}/{repo_name}");
            return Ok(GitHubRepo {
                name: repo_name.to_string(),
                clone_url: format!("https://github.com/{full_name}.git"),
                full_name,
            });
        }
        if head_resp.status() == StatusCode::NOT_FOUND {
            return Err(AppError::GitHub(format!(
                "Repository \"{username}/{repo_name}\" not found (404)"
            )));
        }
        return Err(AppError::GitHub(format!(
            "GitHub returned HTTP {}",
            head_resp.status().as_u16()
        )));
    }
    if !status.is_success() {
        return Err(AppError::GitHub(format!(
            "GitHub API error: HTTP {}",
            status.as_u16()
        )));
    }

    let item: ApiRepo = resp.json().await?;
    Ok(GitHubRepo {
        name: item.name,
        full_name: item.full_name,
        clone_url: item.clone_url,
    })
}

/// Verify a GitHub Personal Access Token by calling `/user`.
pub async fn verify_token(token: &str) -> AppResult<TokenVerification> {
    let client = build_client()?;
    let resp = client
        .get("https://api.github.com/user")
        .header(ACCEPT, "application/vnd.github.v3+json")
        .header(USER_AGENT, "GitBatchCloner/1.1")
        .header(AUTHORIZATION, format!("Bearer {}", token.trim()))
        .send()
        .await?;

    let status = resp.status();
    if status == StatusCode::OK {
        match resp.json::<ApiUser>().await {
            Ok(user) => Ok(TokenVerification {
                valid: true,
                login: Some(user.login),
                error: None,
            }),
            Err(_) => Ok(TokenVerification {
                valid: false,
                login: None,
                error: Some("Could not parse response".into()),
            }),
        }
    } else if status == StatusCode::UNAUTHORIZED {
        Ok(TokenVerification {
            valid: false,
            login: None,
            error: Some("Invalid token (401 Unauthorized)".into()),
        })
    } else {
        Ok(TokenVerification {
            valid: false,
            login: None,
            error: Some(format!("HTTP {}", status.as_u16())),
        })
    }
}

fn urlencoding_segment(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}
