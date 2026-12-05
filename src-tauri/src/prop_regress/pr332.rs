//! PR #332（#331）: 同じセッションを2か所で開く（sessions/ に同じ sessionId の記録が2つ以上ある）と、町の一覧に同じ id の行が
//! 記録の数だけ並び、画面の key、送信、停止の行き先がずれた
//! 性質: 同じ id を名乗る生きたプロセスが何個あっても、町の一覧（agents_from(town_rows())）のその id の行は1つで、
//! 様子はどれかが承認待ちなら承認待ち、どれかが作業中なら作業中になる
use super::super::*;
use crate::native::testtree::{enc, tmp, write};
use proptest::prelude::*;

proptest! {
    #![proptest_config(ProptestConfig { cases: 24, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr332_one_town_row_per_session_id(
        recs in prop::collection::vec((prop::sample::select(vec!["idle", "busy", "waiting"]), 1_000u64..9_000), 2..5),
    ) {
        let _serial = NATIVE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _bin = pty::BIN_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let root = tmp("pr332");
        let id = "33233233-0000-4000-8000-000000000332";
        let cwd = "/tmp/合成/pr332";
        // 記録ごとに生きたプロセス（sleep）を1つ立て、その pid で sessions/<pid>.json を書く
        let mut kids: Vec<std::process::Child> = vec![];
        for (status, started) in &recs {
            let k = std::process::Command::new("/bin/sleep").arg("60").spawn().unwrap();
            write(&root.join(format!("sessions/{}.json", k.id())), &json!({ "pid": k.id(), "sessionId": id, "cwd": cwd,
                "startedAt": started, "kind": "interactive", "status": status, "updatedAt": started + 1 }).to_string());
            kids.push(k);
        }
        write(&root.join(format!("projects/{}/{id}.jsonl", enc(cwd))), "{\"type\":\"user\",\"message\":{\"content\":\"やって\"}}\n");
        native::TEST_HOME.with(|h| *h.borrow_mut() = Some(root.clone()));
        let agents = agents_from(town_rows());
        native::TEST_HOME.with(|h| *h.borrow_mut() = None);
        for k in &mut kids { let _ = k.kill(); let _ = k.wait(); }
        let _ = std::fs::remove_dir_all(&root);
        let rows: Vec<&Value> = agents.iter().filter(|a| a["id"] == id).collect();
        prop_assert_eq!(rows.len(), 1, "同じ id の行が {} 個: {:?}", rows.len(), recs);
        let want = if recs.iter().any(|r| r.0 == "waiting") { "waiting_permission" } else if recs.iter().any(|r| r.0 == "busy") { "running" } else { "idle" };
        prop_assert_eq!(rows[0]["state"].as_str(), Some(want), "{:?}", recs);
    }
}
