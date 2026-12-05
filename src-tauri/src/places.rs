// 新しい世帯のペイン（#89）の「最近の場所」の候補。Claude Code の入力の履歴（~/.claude/history.jsonl）の project と timestamp から作る。
// 履歴の1行は {display, timestamp, project, sessionId, …}（2026-11-21 に実ファイルで見た。23350 行、8.8MB、project は1000か所）。
// - 同じ場所は、いちばん新しい時刻にまとめる。
// - worktree（<リポジトリ>/.claude/worktrees/<名前>/…）は、リポジトリの場所にまとめる。worktree はすぐ消えるので、新しい世帯の行き先にしない。
// - git worktree（.claude/worktrees 以外も）とリポジトリの下のフォルダは、リポジトリの場所にまとめる（#341）。
// - 一時ディレクトリ（/tmp、/var/folders）は出さない。履歴には子への依頼文も入るので、子が作業した場所が並ぶため（#341）。
// - いまディレクトリとして無い場所（消した一時のディレクトリなど）は出さない。
// ファイルの更新時刻と大きさが変わったときだけ読み直す。読むだけで、~/.claude には書かない。

use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 返す件数の上限（画面は新しい順に20件を出す。除く場所があっても足りるように多めに返す）
const MAX: usize = 300;

/// 覚えた一覧。(history.jsonl の (大きさ, 更新時刻), (場所, 最後に使った時刻) の一覧)
type Cached = ((u64, u128), Vec<(String, u64)>);
static CACHE: Mutex<Option<Cached>> = Mutex::new(None);

/// worktree の中なら、リポジトリの場所
pub fn group(path: &str) -> String {
    let p = if path.len() > 1 { path.trim_end_matches('/') } else { path };
    match p.find("/.claude/worktrees/") {
        Some(i) if i > 0 => p[..i].to_string(),
        _ => p.to_string(),
    }
}

/// history.jsonl の中身から、場所ごとの最後の時刻を新しい順に作る
pub fn from_history(text: &str) -> Vec<(String, u64)> {
    let mut at: std::collections::HashMap<String, u64> = std::collections::HashMap::new();
    for line in text.lines() {
        let Ok(v) = serde_json::from_str::<Value>(line) else { continue };
        let (Some(p), Some(t)) = (v["project"].as_str(), v["timestamp"].as_u64()) else { continue };
        if !p.starts_with('/') {
            continue;
        }
        let e = at.entry(group(p)).or_default();
        *e = (*e).max(t);
    }
    let mut v: Vec<(String, u64)> = at.into_iter().collect();
    v.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    v
}

/// 一時ディレクトリか（新しい世帯の行き先にしない）。子がベンチや調べもので作る場所で、残っていても本人が選ぶ場所ではない
pub fn is_temp(path: &str) -> bool {
    ["/tmp", "/private/tmp", "/var/folders", "/private/var/folders"].iter().any(|t| path == *t || path.strip_prefix(t).is_some_and(|r| r.starts_with('/')))
}

/// 場所を、それが属するリポジトリの場所にまとめる。上へたどって最初に .git がある場所を取り、
/// それが worktree（.git がファイルで、gitdir が <本体>/.git/worktrees/<名前>）なら本体の場所にする。
/// ホームとそれより上はたどらない。.git が見つからなければ、場所をそのまま返す
pub fn fold(path: &Path, home: &Path) -> PathBuf {
    let mut d = path;
    while d != home {
        let g = d.join(".git");
        if g.is_dir() {
            return d.to_path_buf();
        }
        if g.is_file() {
            return main_checkout(d, &g).unwrap_or_else(|| d.to_path_buf());
        }
        match d.parent() {
            Some(p) => d = p,
            None => break,
        }
    }
    path.to_path_buf()
}

/// worktree の .git のファイルから、本体の場所を読む。gitdir が相対なら .git のファイルの場所から読む
fn main_checkout(dir: &Path, git_file: &Path) -> Option<PathBuf> {
    let text = fs::read_to_string(git_file).ok()?;
    let gitdir = dir.join(text.trim().strip_prefix("gitdir:")?.trim());
    let s = gitdir.to_str()?;
    let i = s.find("/.git/worktrees/")?;
    let main = PathBuf::from(&s[..i]);
    main.is_dir().then_some(main)
}

/// 新しい世帯の行き先として出す場所。一時ディレクトリと、いま無い場所は None
pub fn place(path: &str) -> Option<String> {
    let p = group(path);
    if is_temp(&p) || !Path::new(&p).is_dir() {
        return None;
    }
    Some(fold(Path::new(&p), &crate::home()).to_string_lossy().into_owned())
}

/// 履歴の場所の一覧を、出す場所ごとの最後の時刻にまとめ直す（新しい順）。keep が None を返した場所は出さない
pub fn merge(list: Vec<(String, u64)>, keep: impl Fn(&str) -> Option<String>) -> Vec<(String, u64)> {
    let mut at: std::collections::HashMap<String, u64> = std::collections::HashMap::new();
    for (p, t) in list {
        let Some(k) = keep(&p) else { continue };
        let e = at.entry(k).or_default();
        *e = (*e).max(t);
    }
    let mut v: Vec<(String, u64)> = at.into_iter().collect();
    v.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    v
}

/// 最近の場所（{path, lastUsedAt} の並び、新しい順）。履歴が読めなければ空
pub fn recent(claude_home: &Path) -> Value {
    let file = claude_home.join("history.jsonl");
    let Ok(meta) = fs::metadata(&file) else { return json!([]) };
    let stamp = (meta.len(), meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_nanos()).unwrap_or(0));
    let list = {
        let mut g = CACHE.lock().unwrap_or_else(|e| e.into_inner());
        match g.as_ref() {
            Some((s, v)) if *s == stamp => v.clone(),
            _ => {
                let v = fs::read_to_string(&file).map(|t| from_history(&t)).unwrap_or_default();
                *g = Some((stamp, v.clone()));
                v
            }
        }
    };
    // まとめ直しは毎回する。worktree を作った・消したことは履歴のファイルが変わらなくても起きる
    json!(merge(list, place)
        .into_iter()
        .take(MAX)
        .map(|(p, t)| json!({ "path": p, "lastUsedAt": t }))
        .collect::<Vec<_>>())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn worktrees_fold_into_the_repo() {
        assert_eq!(group("/Users/a/Documents/fc/.claude/worktrees/x"), "/Users/a/Documents/fc");
        assert_eq!(group("/Users/a/Documents/fc/.claude/worktrees/x/sub"), "/Users/a/Documents/fc");
        assert_eq!(group("/Users/a/Documents/fc/"), "/Users/a/Documents/fc");
        assert_eq!(group("/"), "/");
    }

    #[test]
    fn newest_time_per_place() {
        let h = [
            r#"{"display":"a","timestamp":10,"project":"/r"}"#,
            r#"{"display":"b","timestamp":30,"project":"/r/.claude/worktrees/w"}"#,
            r#"{"display":"c","timestamp":20,"project":"/s"}"#,
            r#"{"display":"d","timestamp":5}"#,
            "{",
        ]
        .join("\n");
        assert_eq!(from_history(&h), vec![("/r".to_string(), 30), ("/s".to_string(), 20)]);
    }

    #[test]
    fn temp_dirs_are_not_places() {
        assert!(is_temp("/private/tmp/takken-read-r3/fable"));
        assert!(is_temp("/tmp/x"));
        assert!(is_temp("/tmp"));
        assert!(is_temp("/var/folders/ab/cd/T/x"));
        assert!(is_temp("/private/var/folders/ab/cd/T/x"));
        assert!(!is_temp("/Users/a/Documents/tmpl"));
        assert!(!is_temp("/Users/a/tmp"));
    }

    /// 試験用の木。root をホームとみなす
    fn tree(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("fc-places-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("repo/.git/worktrees/x")).unwrap();
        fs::create_dir_all(root.join("repo/sub/deep")).unwrap();
        fs::create_dir_all(root.join("repo.wt/x/src")).unwrap();
        fs::write(root.join("repo.wt/x/.git"), format!("gitdir: {}\n", root.join("repo/.git/worktrees/x").display())).unwrap();
        fs::create_dir_all(root.join("repo-rel")).unwrap();
        fs::write(root.join("repo-rel/.git"), "gitdir: repo/.git/worktrees/x\n").unwrap();
        fs::create_dir_all(root.join("plain/inner")).unwrap();
        root
    }

    #[test]
    fn worktrees_and_subfolders_fold_into_the_repo() {
        let root = tree("fold");
        let repo = root.join("repo");
        assert_eq!(fold(&root.join("repo"), &root), repo);
        assert_eq!(fold(&root.join("repo/sub/deep"), &root), repo);
        assert_eq!(fold(&root.join("repo.wt/x"), &root), repo);
        assert_eq!(fold(&root.join("repo.wt/x/src"), &root), repo);
        // 相対の gitdir は .git のファイルの場所から読む（root/repo-rel/repo/.git は無いので、そこには寄せない）
        assert_eq!(fold(&root.join("repo-rel"), &root), root.join("repo-rel"));
        // git でないフォルダはそのまま。ホームより上はたどらない
        assert_eq!(fold(&root.join("plain/inner"), &root), root.join("plain/inner"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn merge_drops_and_folds() {
        let root = tree("merge");
        let r = |p: &str| root.join(p).display().to_string();
        let list = vec![(r("repo.wt/x"), 30), (r("repo"), 10), (r("repo/sub"), 20), ("/private/tmp/a/fable".to_string(), 40), (r("plain"), 5)];
        // 試験の木は一時ディレクトリの下にあるので、木の外だけ is_temp で見る
        let in_tree = |p: &str| p.starts_with(root.to_str().unwrap());
        let keep = |p: &str| (in_tree(p) || !is_temp(p)).then(|| fold(Path::new(p), &root).display().to_string());
        assert_eq!(merge(list, keep), vec![(r("repo"), 30), (r("plain"), 5)]);
        let _ = fs::remove_dir_all(&root);
    }
}

#[cfg(test)] mod prop_regress;
