//! PR #322（#299）: 「更新して再起動」が本体の checkout の作業ツリーの scripts/release-stable.sh を走らせていたので、
//! ローカルの main が pull されずに古いと、origin/main に入れた台本の直しが更新に入らなかった
//! 性質: 本体の checkout がどんな状態でも（origin より遅れている、作業ツリーの台本を書き換えてある、ローカルだけのコミットがある、台本を消してある）、
//! 更新の台本（WRAPPER）が走らせる release-stable.sh は origin/main のものになる。本体の作業ツリーとブランチは変わらない
use super::super::*;
use proptest::prelude::*;

fn git(dir: &Path, args: &[&str]) -> String {
    let o = Command::new("git").arg("-C").arg(dir).args(["-c", "user.email=t@example.invalid", "-c", "user.name=t", "-c", "init.defaultBranch=main", "-c", "commit.gpgsign=false"]).args(args).output().unwrap();
    assert!(o.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&o.stderr));
    String::from_utf8_lossy(&o.stdout).trim().to_string()
}

/// 偽の release-stable.sh。走ったら自分の版を $MARK に書く。引数（origin/main）も書く
fn put_script(dir: &Path, version: &str) {
    use std::os::unix::fs::PermissionsExt;
    let p = dir.join("scripts/release-stable.sh");
    fs::create_dir_all(p.parent().unwrap()).unwrap();
    fs::write(&p, format!("#!/bin/sh\nprintf '%s %s' '{version}' \"$1\" > \"$MARK\"\n")).unwrap();
    fs::set_permissions(&p, fs::Permissions::from_mode(0o755)).unwrap();
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 12, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr322_update_runs_the_origin_main_script(
        // 本体の checkout の状態（少なくとも1つは origin/main と違う）
        state in (any::<bool>(), any::<bool>(), any::<bool>(), any::<bool>()).prop_filter("origin/main と同じ状態は除く", |s| s.0 || s.1 || s.2 || s.3),
        v in "[a-z0-9]{1,8}",
    ) {
        let (behind, dirty, local_commit, removed) = state;
        let root = std::env::temp_dir().join(format!("fc-prop-pr322-{}-{}", std::process::id(), fastrand::u64(..)));
        let (origin, work, repo) = (root.join("origin.git"), root.join("work"), root.join("repo"));
        fs::create_dir_all(&work).unwrap();
        git(&root, &["init", "-q", "--bare", origin.to_str().unwrap()]);
        git(&work, &["init", "-q"]);
        git(&work, &["remote", "add", "origin", origin.to_str().unwrap()]);
        put_script(&work, "old");
        git(&work, &["add", "-A"]);
        git(&work, &["commit", "-q", "-m", "old"]);
        git(&work, &["push", "-q", "origin", "HEAD:main"]);
        git(&root, &["clone", "-q", "-b", "main", origin.to_str().unwrap(), repo.to_str().unwrap()]);
        let mut want = "old".to_string();
        if behind {
            // origin/main に台本の直しが入ったが、本体の checkout は pull していない
            want = format!("new-{v}");
            put_script(&work, &want);
            git(&work, &["commit", "-q", "-am", "new"]);
            git(&work, &["push", "-q", "origin", "HEAD:main"]);
        }
        if local_commit {
            put_script(&repo, "local-commit");
            git(&repo, &["commit", "-q", "-am", "local"]);
        }
        if dirty {
            put_script(&repo, "dirty");
        }
        if removed {
            fs::remove_file(repo.join("scripts/release-stable.sh")).unwrap();
        }
        let head = git(&repo, &["rev-parse", "HEAD"]);
        let status = git(&repo, &["status", "--porcelain"]);
        let (mark, exit) = (root.join("mark"), root.join("exit"));
        let out = Command::new("/bin/bash").arg("-c").arg(WRAPPER).arg("update-run").arg(&repo).arg(&exit)
            .env("MARK", &mark).env("TMPDIR", &root).current_dir(&repo).output().unwrap();
        let ran = fs::read_to_string(&mark).unwrap_or_default();
        let head_after = git(&repo, &["rev-parse", "HEAD"]);
        let status_after = git(&repo, &["status", "--porcelain"]);
        let _ = fs::remove_dir_all(&root);
        prop_assert_eq!(ran, format!("{want} origin/main"), "走った台本が origin/main のものでない（behind {} dirty {} local {} removed {}）: {}", behind, dirty, local_commit, removed, String::from_utf8_lossy(&out.stdout));
        prop_assert_eq!(head_after, head);
        prop_assert_eq!(status_after, status);
    }
}
