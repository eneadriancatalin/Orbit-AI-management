//! Git integration through the native `git` CLI (argument vectors only, no
//! shell). Destructive operations refuse to proceed on dirty trees unless the
//! caller explicitly passes `force` after a user confirmation.

use crate::error::{AppError, AppResult};
use crate::models::{ChangedFile, FileDiff, GitSummary};
use crate::procutil::hidden_command;
use std::collections::BTreeMap;
use std::path::Path;

const MAX_DIFF_BYTES: usize = 512 * 1024;

fn git(dir: &Path, args: &[&str]) -> AppResult<String> {
    let out = hidden_command("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .output()
        .map_err(|e| AppError::Git(format!("could not run git: {e}")))?;
    if !out.status.success() {
        let msg = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(AppError::Git(if msg.is_empty() { format!("git {} failed", args.join(" ")) } else { msg }));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Like `git` but returns stdout even for exit code 1 (diff --no-index).
fn git_lenient(dir: &Path, args: &[&str]) -> AppResult<String> {
    let out = hidden_command("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
        .map_err(|e| AppError::Git(format!("could not run git: {e}")))?;
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

pub fn available() -> bool {
    hidden_command("git").arg("--version").output().map(|o| o.status.success()).unwrap_or(false)
}

pub fn is_repo(dir: &Path) -> bool {
    git(dir, &["rev-parse", "--is-inside-work-tree"]).map(|s| s.trim() == "true").unwrap_or(false)
}

pub fn repo_root(dir: &Path) -> AppResult<String> {
    Ok(git(dir, &["rev-parse", "--show-toplevel"])?.trim().to_string())
}

pub fn summary(dir: &Path) -> GitSummary {
    let Ok(out) = git(dir, &["status", "--porcelain=v2", "--branch", "--untracked-files=normal"]) else {
        return GitSummary::default();
    };
    let mut s = GitSummary { is_repo: true, ..Default::default() };
    for line in out.lines() {
        if let Some(h) = line.strip_prefix("# branch.head ") {
            s.branch = if h == "(detached)" { Some("HEAD (detached)".into()) } else { Some(h.to_string()) };
        } else if let Some(ab) = line.strip_prefix("# branch.ab ") {
            let mut it = ab.split_whitespace();
            s.ahead = it.next().and_then(|a| a.trim_start_matches('+').parse().ok()).unwrap_or(0);
            s.behind = it.next().and_then(|b| b.trim_start_matches('-').parse().ok()).unwrap_or(0);
        } else if line.starts_with("1 ") || line.starts_with("2 ") || line.starts_with("u ") {
            s.modified += 1;
        } else if line.starts_with("? ") {
            s.untracked += 1;
        }
    }
    s
}

pub fn branches(dir: &Path) -> AppResult<Vec<String>> {
    Ok(git(dir, &["for-each-ref", "--format=%(refname:short)", "refs/heads"])?
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect())
}

pub fn current_branch(dir: &Path) -> Option<String> {
    git(dir, &["rev-parse", "--abbrev-ref", "HEAD"]).ok().map(|s| s.trim().to_string()).filter(|s| s != "HEAD")
}

pub fn valid_branch_name(dir: &Path, name: &str) -> bool {
    git(dir, &["check-ref-format", "--branch", name]).is_ok()
}

fn has_head(dir: &Path) -> bool {
    git(dir, &["rev-parse", "--verify", "--quiet", "HEAD"]).is_ok()
}

/// Ref to diff against: merge-base with `base` when given, else HEAD.
fn diff_base(dir: &Path, base: Option<&str>) -> Option<String> {
    if let Some(b) = base {
        if let Ok(mb) = git(dir, &["merge-base", "HEAD", b]) {
            return Some(mb.trim().to_string());
        }
    }
    if has_head(dir) { Some("HEAD".into()) } else { None }
}

/// Files changed in the working tree (and, for worktrees, on the branch
/// since it forked from `base`), with line counts.
pub fn changed_files(dir: &Path, base: Option<&str>) -> AppResult<Vec<ChangedFile>> {
    let mut map: BTreeMap<String, ChangedFile> = BTreeMap::new();
    if let Some(r) = diff_base(dir, base) {
        for line in git(dir, &["diff", "--name-status", "-M", &r])?.lines() {
            let mut parts = line.split('\t');
            let st = parts.next().unwrap_or("");
            let path = parts.last().unwrap_or("").to_string();
            if path.is_empty() {
                continue;
            }
            let status = match st.chars().next() {
                Some('A') => "A",
                Some('D') => "D",
                Some('R') => "R",
                _ => "M",
            };
            map.insert(path.clone(), ChangedFile { path, status: status.into(), additions: 0, deletions: 0 });
        }
        for line in git(dir, &["diff", "--numstat", "-M", &r])?.lines() {
            let parts: Vec<&str> = line.split('\t').collect();
            if parts.len() < 3 {
                continue;
            }
            let path = parts[2].rsplit(" => ").next().unwrap_or(parts[2]).trim_end_matches('}').to_string();
            if let Some(f) = map.get_mut(&path) {
                f.additions = parts[0].parse().unwrap_or(0);
                f.deletions = parts[1].parse().unwrap_or(0);
            }
        }
    } else {
        // Repository without commits: everything staged counts as added.
        for line in git(dir, &["diff", "--cached", "--numstat"])?.lines() {
            let parts: Vec<&str> = line.split('\t').collect();
            if parts.len() >= 3 {
                map.insert(parts[2].into(), ChangedFile {
                    path: parts[2].into(),
                    status: "A".into(),
                    additions: parts[0].parse().unwrap_or(0),
                    deletions: 0,
                });
            }
        }
    }
    for path in git(dir, &["ls-files", "--others", "--exclude-standard"])?.lines() {
        if path.is_empty() || map.contains_key(path) {
            continue;
        }
        let lines = std::fs::read(dir.join(path))
            .ok()
            .filter(|b| b.len() < 2_000_000 && !b.contains(&0))
            .map(|b| b.iter().filter(|&&c| c == b'\n').count() as u32)
            .unwrap_or(0);
        map.insert(path.into(), ChangedFile { path: path.into(), status: "?".into(), additions: lines, deletions: 0 });
    }
    Ok(map.into_values().collect())
}

pub fn file_diff(dir: &Path, file: &str, base: Option<&str>) -> AppResult<FileDiff> {
    if file.contains("..") && Path::new(file).components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(AppError::Invalid("Invalid path".into()));
    }
    let untracked = !git(dir, &["ls-files", "--others", "--exclude-standard", "--", file])?.trim().is_empty();
    let mut diff = if untracked {
        git_lenient(dir, &["diff", "--no-color", "--no-index", "--", "/dev/null", file])?
    } else if let Some(r) = diff_base(dir, base) {
        git(dir, &["diff", "--no-color", "-M", &r, "--", file])?
    } else {
        git(dir, &["diff", "--no-color", "--cached", "--", file])?
    };
    let binary = diff.contains("Binary files ") && !diff.contains("@@");
    let truncated = diff.len() > MAX_DIFF_BYTES;
    if truncated {
        let mut cut = MAX_DIFF_BYTES;
        while !diff.is_char_boundary(cut) {
            cut -= 1;
        }
        diff.truncate(cut);
    }
    Ok(FileDiff { path: file.into(), diff, binary, truncated })
}

pub fn status_fingerprint(dir: &Path) -> Option<(String, usize)> {
    let out = git(dir, &["status", "--porcelain"]).ok()?;
    let n = out.lines().filter(|l| !l.is_empty()).count();
    Some((out, n))
}

/* ------------------------------ worktrees ------------------------------ */

pub fn worktree_add(repo: &Path, path: &Path, branch: &str, base: Option<&str>, create: bool) -> AppResult<()> {
    if path.exists() {
        return Err(AppError::Invalid(format!("Worktree folder already exists: {}", path.display())));
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let p = path.to_string_lossy().to_string();
    if create {
        let mut args = vec!["worktree", "add", "-b", branch, p.as_str()];
        if let Some(b) = base {
            args.push(b);
        }
        git(repo, &args)?;
    } else {
        git(repo, &["worktree", "add", p.as_str(), branch])?;
    }
    Ok(())
}

pub fn is_dirty(dir: &Path) -> bool {
    git(dir, &["status", "--porcelain"]).map(|s| !s.trim().is_empty()).unwrap_or(false)
}

/// Remove a worktree. Refuses when it has uncommitted changes unless `force`.
/// The branch itself is always kept.
pub fn worktree_remove(repo: &Path, path: &Path, force: bool) -> AppResult<()> {
    if path.exists() && is_dirty(path) && !force {
        return Err(AppError::Invalid(
            "This worktree has uncommitted changes. Confirm a forced removal to discard them.".into(),
        ));
    }
    let p = path.to_string_lossy().to_string();
    if path.exists() {
        let mut args = vec!["worktree", "remove", p.as_str()];
        if force {
            args.push("--force");
        }
        git(repo, &args)?;
    } else {
        git(repo, &["worktree", "prune"])?;
    }
    Ok(())
}

/// Stage everything and commit it with the user's message. Never pushes.
/// Returns the new commit's short hash.
pub fn commit_all(dir: &Path, message: &str) -> AppResult<String> {
    git(dir, &["add", "-A"])?;
    if git(dir, &["diff", "--cached", "--quiet"]).is_ok() {
        return Err(AppError::Git("There is nothing to commit.".into()));
    }
    git(dir, &["commit", "-m", message])?;
    Ok(git(dir, &["rev-parse", "--short", "HEAD"])?.trim().to_string())
}
