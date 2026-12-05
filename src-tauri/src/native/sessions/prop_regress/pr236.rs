//! PR #236（#233）: 生きているかを pid だけで決めていたので、記録が残ったまま pid が別のプロセスに使い回されると、幽霊のセッションが町に出た
//! 性質: sessions/<pid>.json の pid が生きていても、記録の procStart（lstart の形）が今のプロセスの起動時刻と違えば、
//! live にも live_pid_of にも出ない。同じ起動時刻なら、日の前の空白の数が違っても出る
use super::super::*;
use crate::native::testtree::{session, tmp};
use proptest::prelude::*;

/// 自分の起動時刻を、claude 本体と同じコマンドで取る（製品側の関数は使わない）
fn my_lstart() -> String {
    let out = std::process::Command::new("/bin/sh")
        .args(["-c", &format!("LC_ALL=C TZ=UTC ps -o lstart= -p {}", std::process::id())])
        .output()
        .unwrap();
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn words(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn set_proc_start(root: &std::path::Path, proc_start: &str) {
    let p = root.join(format!("sessions/{}.json", std::process::id()));
    let mut v: Value = serde_json::from_str(&fs::read_to_string(&p).unwrap()).unwrap();
    v["procStart"] = json!(proc_start);
    fs::write(&p, v.to_string()).unwrap();
}

/// lstart の形の文字列。日が1桁のときは ps と同じく空白を2つにすることもある
fn lstart() -> impl Strategy<Value = String> {
    (
        prop::sample::select(vec!["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
        prop::sample::select(vec!["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]),
        1u8..=28,
        0u8..24,
        0u8..60,
        0u8..60,
        1990u16..2100,
        any::<bool>(),
    )
        .prop_map(|(w, m, d, h, mi, s, y, pad)| {
            let sep = if pad && d < 10 { "  " } else { " " };
            format!("{w} {m}{sep}{d} {h:02}:{mi:02}:{s:02} {y}")
        })
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 48, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr236_reused_pid_with_other_proc_start_is_not_live(ps in lstart(), trailing in "[ ]{0,3}") {
        let now = my_lstart();
        prop_assume!(!now.is_empty());
        prop_assume!(words(&ps) != words(&now));
        let root = tmp("pr236-ghost");
        let sid = "23323323-aaaa-bbbb-cccc-000000000233";
        session(&root, sid, "/tmp/合成/pr236", "idle");
        set_proc_start(&root, &format!("{ps}{trailing}"));
        let mut st = Stats::default();
        let rows = live(&root, &mut st);
        let _ = fs::remove_dir_all(&root);
        prop_assert!(rows.iter().all(|s| s.id != sid), "pid を使い回した記録が生きている扱い: {ps}");
        let root = tmp("pr236-ghost-pid");
        session(&root, sid, "/tmp/合成/pr236", "idle");
        set_proc_start(&root, &ps);
        let found = live_pid_of(&root, sid);
        let _ = fs::remove_dir_all(&root);
        prop_assert_eq!(found, None);
    }

    #[test]
    fn pr236_matching_proc_start_is_live(double in any::<bool>(), trailing in "[ ]{0,3}") {
        let now = my_lstart();
        prop_assume!(!now.is_empty());
        // ps は日が1桁だと空白を2つ入れる。記録と今の出力で空白の数が違っても同じ起動時刻
        let w: Vec<&str> = now.split_whitespace().collect();
        let rec = if double && w.len() == 5 { format!("{} {}  {} {} {}{trailing}", w[0], w[1], w[2], w[3], w[4]) } else { format!("{now}{trailing}") };
        let root = tmp("pr236-live");
        let sid = "23623623-aaaa-bbbb-cccc-000000000236";
        session(&root, sid, "/tmp/合成/pr236", "idle");
        set_proc_start(&root, &rec);
        let mut st = Stats::default();
        let n = live(&root, &mut st).iter().filter(|s| s.id == sid).count();
        let pid = live_pid_of(&root, sid);
        let _ = fs::remove_dir_all(&root);
        prop_assert_eq!(n, 1);
        prop_assert_eq!(pid, Some(std::process::id()));
    }
}
