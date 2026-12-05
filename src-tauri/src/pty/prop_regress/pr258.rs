//! PR #258（#251）: cam が --default のコマンド（プロファイルのディレクトリが無い）を best に選んだとき、env を触らなかったので、
//! アプリの環境にプロファイルの CLAUDE_CONFIG_DIR があると（cam のプロファイルで動くセッションから開いた）、そのプロファイルで claude が立った
//! 性質: cam usage の best にプロファイルのディレクトリが無ければ、アプリの環境にどんな CLAUDE_CONFIG_DIR があっても、
//! 立てた claude の環境に CLAUDE_CONFIG_DIR は無く（~/.claude のログインで立つ）、cam sync は掛けない
use super::super::*;
use proptest::prelude::*;
use std::os::unix::fs::PermissionsExt;

/// 偽の cam（usage は usage.json を返し、sync は名前を sync.log に足す）と、環境を env.txt に書いて寝る代役の claude
fn stand_ins(dir: &std::path::Path, usage: &str) {
    std::fs::write(dir.join("usage.json"), usage).unwrap();
    let cam = format!("#!/bin/sh\ncase \"$1\" in\n  usage) cat '{d}/usage.json' ;;\n  sync) echo \"$2\" >> '{d}/sync.log' ;;\nesac\n", d = dir.display());
    let claude = format!("#!/bin/sh\nenv > '{d}/env.txt.tmp' && mv '{d}/env.txt.tmp' '{d}/env.txt'\nexec sleep 30\n", d = dir.display());
    for (n, body) in [("cam", cam), ("claude", claude)] {
        std::fs::write(dir.join(n), body).unwrap();
        std::fs::set_permissions(dir.join(n), std::fs::Permissions::from_mode(0o755)).unwrap();
    }
}

/// 代役で立て、代役の環境の CLAUDE_CONFIG_DIR を返す（無ければ None）。立てた代役は止め、台帳から消えるまで待つ
fn launched_config_dir(dir: &std::path::Path, inherited: &str) -> Option<String> {
    let _serial = crate::NATIVE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let _g = BIN_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let prev = std::env::var("CLAUDE_CONFIG_DIR").ok();
    unsafe {
        std::env::set_var("FC_CLAUDE_BIN", dir.join("claude"));
        std::env::set_var("FC_CAM_BIN", dir.join("cam"));
        std::env::set_var("FC_CAM_PROFILES", dir.join("profiles"));
        std::env::set_var("CLAUDE_CONFIG_DIR", inherited);
    }
    assert_eq!(std::env::var("FC_CLAUDE_BIN").ok().map(PathBuf::from), Some(dir.join("claude")), "代役を指していない");
    let r = spawn(dir.to_str().unwrap(), None, &[], 80, 24, || {});
    unsafe {
        std::env::remove_var("FC_CLAUDE_BIN");
        std::env::remove_var("FC_CAM_BIN");
        std::env::remove_var("FC_CAM_PROFILES");
        match &prev { Some(v) => std::env::set_var("CLAUDE_CONFIG_DIR", v), None => std::env::remove_var("CLAUDE_CONFIG_DIR") }
    }
    let id = r.unwrap()["id"].as_str().unwrap().to_string();
    let t0 = Instant::now();
    let env = loop {
        if let Ok(s) = std::fs::read_to_string(dir.join("env.txt")) { break s; }
        assert!(t0.elapsed() < Duration::from_secs(5), "代役の claude が env.txt を書かなかった");
        std::thread::sleep(Duration::from_millis(20));
    };
    kill(&id).unwrap();
    while owns(&id) {
        assert!(t0.elapsed() < Duration::from_secs(10), "止めた代役が台帳から消えない");
        std::thread::sleep(Duration::from_millis(20));
    }
    env.lines().find_map(|l| l.strip_prefix("CLAUDE_CONFIG_DIR=")).map(String::from)
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 16, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr258_launch_drops_the_inherited_config_dir_for_a_default_command(
        name in "[a-z][a-z0-9_-]{0,7}",
        inherited in prop_oneof!["/[a-z]{1,6}/\\.cam/profiles/[a-z]{1,5}", "/Users/[a-z]{1,6}/\\.claude", "/nowhere/[a-z]{1,8}"],
        other_profile in proptest::option::of("[a-z]{1,6}"),
    ) {
        let dir = std::env::temp_dir().join(format!("fc-prop-pr258-{}-{}", std::process::id(), fastrand::u64(..)));
        std::fs::create_dir_all(dir.join("profiles")).unwrap();
        // ほかのプロファイルはあってもよい。best の名前のディレクトリだけが無い
        if let Some(o) = other_profile.filter(|o| *o != name) {
            std::fs::create_dir_all(dir.join("profiles").join(o)).unwrap();
        }
        stand_ins(&dir, &serde_json::json!({ "best": name, "choice": "normal", "next_available": null, "accounts": [] }).to_string());
        let got = launched_config_dir(&dir, &inherited);
        let synced = dir.join("sync.log").exists();
        let _ = std::fs::remove_dir_all(&dir);
        prop_assert_eq!(got, None, "--default のコマンド {} でも、アプリの環境の {} のまま立った", name, inherited);
        prop_assert!(!synced, "--default のコマンドに cam sync を掛けた");
    }
}
