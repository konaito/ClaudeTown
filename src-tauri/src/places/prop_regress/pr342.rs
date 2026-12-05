//! PR #342（#341）: 最近の場所に、子が作業した一時ディレクトリ（/tmp、/var/folders）と、git worktree やリポジトリの下のフォルダが
//! そのまま並んだ
//! 性質: 履歴にどんな場所が混ざっても、recent が返す場所は一時ディレクトリの下に無く、リポジトリの下の場所（worktree、下のフォルダ）は
//! リポジトリの場所1つにまとまり、その時刻はまとめた場所のうちいちばん新しい時刻になる
use super::super::*;
use proptest::prelude::*;
use std::collections::BTreeMap;
use std::path::PathBuf;

/// 一時ディレクトリでもリポジトリの中でもない置き場（cargo の target の下）
fn base(tag: &str) -> PathBuf {
    let exe = std::env::current_exe().unwrap();
    let target = exe.ancestors().find(|a| a.file_name().is_some_and(|n| n == "debug")).and_then(|d| d.parent()).unwrap().to_path_buf();
    let b = target.join(format!("fc-prop-{tag}-{}-{}", std::process::id(), fastrand::u64(..)));
    fs::create_dir_all(&b).unwrap();
    b
}

fn is_under_temp(p: &str) -> bool {
    ["/tmp", "/private/tmp", "/var/folders", "/private/var/folders"].iter().any(|t| p == *t || p.starts_with(&format!("{t}/")))
}

#[derive(Clone, Debug)]
enum Where {
    Root,
    Sub(u8),
    Worktree(u8),
    WorktreeSub(u8),
}

fn place_kind() -> impl Strategy<Value = Where> {
    prop_oneof![Just(Where::Root), (0u8..3).prop_map(Where::Sub), (0u8..3).prop_map(Where::Worktree), (0u8..3).prop_map(Where::WorktreeSub)]
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 32, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr342_recent_places_have_no_temp_dirs_and_fold_into_repos(
        entries in prop::collection::vec((0usize..3, place_kind(), 1u64..1_000_000), 1..10),
        temps in prop::collection::vec((any::<bool>(), "[a-z]{1,6}", 1u64..1_000_000), 0..4),
    ) {
        let b = base("pr342");
        let home = b.join("claude-home");
        fs::create_dir_all(&home).unwrap();
        let mut lines = vec![];
        let mut want: BTreeMap<String, u64> = BTreeMap::new();
        for (r, w, t) in &entries {
            let repo = b.join(format!("repo{r}"));
            fs::create_dir_all(repo.join(".git")).unwrap();
            let p = match w {
                Where::Root => repo.clone(),
                Where::Sub(i) => repo.join(format!("sub{i}/deep")),
                Where::Worktree(i) | Where::WorktreeSub(i) => {
                    let name = format!("w{i}");
                    let wt = b.join(format!("repo{r}.wt/{name}"));
                    fs::create_dir_all(repo.join(".git/worktrees").join(&name)).unwrap();
                    fs::create_dir_all(&wt).unwrap();
                    fs::write(wt.join(".git"), format!("gitdir: {}\n", repo.join(".git/worktrees").join(&name).display())).unwrap();
                    if matches!(w, Where::WorktreeSub(_)) { wt.join("src") } else { wt }
                }
            };
            fs::create_dir_all(&p).unwrap();
            lines.push(json!({ "display": "x", "timestamp": t, "project": p.to_string_lossy(), "sessionId": "s" }).to_string());
            let e = want.entry(repo.to_string_lossy().into_owned()).or_default();
            *e = (*e).max(*t);
        }
        let mut made = vec![];
        for (slash_tmp, name, t) in &temps {
            // 残っている一時ディレクトリ（子が作業した場所）
            let d = if *slash_tmp { PathBuf::from(format!("/tmp/fc-prop-pr342-{}-{name}", fastrand::u64(..))) } else { std::env::temp_dir().join(format!("fc-prop-pr342-{name}-{}", fastrand::u64(..))) };
            fs::create_dir_all(&d).unwrap();
            lines.push(json!({ "display": "x", "timestamp": t, "project": d.to_string_lossy(), "sessionId": "s" }).to_string());
            made.push(d);
        }
        fs::write(home.join("history.jsonl"), lines.join("\n") + "\n").unwrap();
        let got = recent(&home);
        for d in &made { let _ = fs::remove_dir_all(d); }
        let _ = fs::remove_dir_all(&b);
        let got: Vec<(String, u64)> = got.as_array().unwrap().iter().map(|v| (v["path"].as_str().unwrap().to_string(), v["lastUsedAt"].as_u64().unwrap())).collect();
        for (p, _) in &got {
            prop_assert!(!is_under_temp(p), "一時ディレクトリが最近の場所に出た: {p}");
        }
        let mine: BTreeMap<String, u64> = got.into_iter().filter(|(p, _)| p.starts_with(&b.to_string_lossy().into_owned())).collect();
        prop_assert_eq!(mine, want);
    }
}
