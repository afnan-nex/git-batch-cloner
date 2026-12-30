use crate::models::ParsedGitHubInput;
use directories::UserDirs;
use std::path::{Path, PathBuf};
use url::Url;

/// Parse a GitHub URL or bare `username` / `username/repo` into structured data.
pub fn parse_github_input(input: &str) -> Option<ParsedGitHubInput> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return None;
    }

    // Strip query params, fragments, and trailing slashes
    let without_query = trimmed.split(['?', '#']).next().unwrap_or(trimmed);
    let cleaned = without_query.trim_end_matches('/');

    if cleaned.starts_with("http://") || cleaned.starts_with("https://") {
        let url = Url::parse(cleaned).ok()?;
        if url.host_str() != Some("github.com") {
            return None;
        }
        let parts: Vec<&str> = url.path_segments()?.filter(|s| !s.is_empty()).collect();
        if parts.is_empty() {
            return None;
        }
        if parts.len() == 1 {
            if !is_valid_github_name(parts[0]) {
                return None;
            }
            return Some(ParsedGitHubInput {
                target_type: "user".to_string(),
                username: parts[0].to_string(),
                repo_name: None,
            });
        }
        if !is_valid_github_name(parts[0]) || !is_valid_github_name(parts[1]) {
            return None;
        }
        return Some(ParsedGitHubInput {
            target_type: "repo".to_string(),
            username: parts[0].to_string(),
            repo_name: Some(parts[1].trim_end_matches(".git").to_string()),
        });
    }

    let parts: Vec<&str> = cleaned.split('/').filter(|s| !s.is_empty()).collect();
    match parts.len() {
        1 => {
            if !is_valid_github_name(parts[0]) {
                return None;
            }
            Some(ParsedGitHubInput {
                target_type: "user".to_string(),
                username: parts[0].to_string(),
                repo_name: None,
            })
        }
        2 => {
            if !is_valid_github_name(parts[0]) || !is_valid_github_name(parts[1]) {
                return None;
            }
            Some(ParsedGitHubInput {
                target_type: "repo".to_string(),
                username: parts[0].to_string(),
                repo_name: Some(parts[1].trim_end_matches(".git").to_string()),
            })
        }
        _ => None,
    }
}

/// Validate a GitHub username or repository name.
pub fn is_valid_github_name(name: &str) -> bool {
    let len = name.len();
    if len == 0 || len > 100 {
        return false;
    }
    name.bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-'))
}

/// Sanitize a name for use as a filesystem path component.
pub fn sanitize_fs_name(name: &str) -> String {
    name.chars()
        .map(|c| {
            if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
                || (c as u32) < 0x20
            {
                '_'
            } else {
                c
            }
        })
        .take(100)
        .collect()
}

/// Return the platform-appropriate default clone directory template.
pub fn default_clone_directory() -> String {
    if cfg!(target_os = "windows") {
        "%USERPROFILE%\\Downloads".to_string()
    } else {
        "$HOME/Downloads".to_string()
    }
}

/// Return the user's home directory using `directories::UserDirs` with env fallbacks.
pub fn user_home_dir() -> PathBuf {
    if let Some(dirs) = UserDirs::new() {
        return dirs.home_dir().to_path_buf();
    }
    if let Ok(home) = std::env::var("HOME") {
        if !home.is_empty() {
            return PathBuf::from(home);
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        if !profile.is_empty() {
            return PathBuf::from(profile);
        }
    }
    PathBuf::from(".")
}

/// Expand `~`, `%USERPROFILE%`, `$USERPROFILE`, `%HOME%`, `$HOME`, `${HOME}` and normalize separators.
pub fn expand_path(raw: &str) -> PathBuf {
    let home = user_home_dir();
    let home_str = home.to_string_lossy();

    let mut s = raw.trim().to_string();

    if s == "~" {
        return home;
    }
    if s.starts_with("~/") || s.starts_with("~\\") {
        s = format!("{}{}", home_str, &s[1..]);
    }

    for token in [
        "%USERPROFILE%",
        "%userprofile%",
        "$USERPROFILE",
        "%HOME%",
        "%home%",
        "${HOME}",
        "$HOME",
    ] {
        if s.contains(token) {
            s = s.replace(token, &home_str);
        }
    }

    if cfg!(target_os = "windows") {
        s = s.replace('/', "\\");
    } else {
        s = s.replace('\\', "/");
    }

    normalize_path(Path::new(&s))
}

fn normalize_path(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                out.pop();
            }
            c => out.push(c.as_os_str()),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_bare_username_and_repo() {
        let u = parse_github_input("afnan-nex").unwrap();
        assert_eq!(u.target_type, "user");
        assert_eq!(u.username, "afnan-nex");
        assert_eq!(u.repo_name, None);

        let r = parse_github_input("afnan-nex/example").unwrap();
        assert_eq!(r.target_type, "repo");
        assert_eq!(r.username, "afnan-nex");
        assert_eq!(r.repo_name.as_deref(), Some("example"));
    }

    #[test]
    fn parses_github_urls() {
        let u = parse_github_input("https://github.com/afnan-nex/").unwrap();
        assert_eq!(u.target_type, "user");
        assert_eq!(u.username, "afnan-nex");

        let r = parse_github_input("https://github.com/afnan-nex/example.git?tab=readme").unwrap();
        assert_eq!(r.target_type, "repo");
        assert_eq!(r.username, "afnan-nex");
        assert_eq!(r.repo_name.as_deref(), Some("example"));
    }

    #[test]
    fn rejects_non_github_urls() {
        assert!(parse_github_input("https://gitlab.com/user/repo").is_none());
        assert!(parse_github_input("").is_none());
    }

    #[test]
    fn sanitizes_fs_names() {
        assert_eq!(sanitize_fs_name("my:bad*name?"), "my_bad_name_");
    }

    #[test]
    fn expands_home_tokens() {
        let expanded = expand_path("~/Downloads");
        assert!(expanded.ends_with("Downloads"));
    }
}
