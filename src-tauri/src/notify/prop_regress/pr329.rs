//! PR #329（#328）: 同じ id の行が複数ある（同じセッションを2か所で開いている）と、行ごとに記録を上書きしたので、
//! 待ちの行と作業中の行が並ぶ間、一覧を読むたびに待ちの通知を出し直した
//! 性質: 一覧を何回読んでも、ある id の通知は、その id のどれかの行が待ちになった回（前にその id が出た回は、どの行も待ちでなかった）にしか出ず、1回に1つまで
use super::super::*;
use proptest::prelude::*;

const START: u64 = 10_000;

#[derive(Clone, Copy, Debug)]
enum Row {
    Working,
    Approval,
    Reply,
    Idle,
}

fn row(id: &str, r: Row) -> Value {
    match r {
        Row::Working => json!({ "id": id, "kind": "terminal", "state": "running", "report": { "phase": "working" } }),
        Row::Approval => json!({ "id": id, "name": "子", "kind": "terminal", "state": "waiting_permission", "lastActivityAt": START + 1,
            "report": { "phase": "needs_you", "needs": "Bash を使ってよいか", "updated_at": START + 1 } }),
        Row::Reply => json!({ "id": id, "name": "子", "kind": "terminal", "state": "idle", "lastActivityAt": START + 5,
            "report": { "phase": "needs_you", "next": "どちらにするか", "updated_at": START + 5 } }),
        Row::Idle => json!({ "id": id, "kind": "terminal", "state": "idle", "report": { "phase": "resting", "updated_at": START + 5 } }),
    }
}

fn kind() -> impl Strategy<Value = Row> {
    prop::sample::select(vec![Row::Working, Row::Approval, Row::Reply, Row::Idle])
}

/// 1回の一覧。id ごとに 0〜3 行（0 行はその回に出ない）。行の並びも混ぜる
fn poll() -> impl Strategy<Value = Vec<(usize, Row)>> {
    (prop::collection::vec(kind(), 0..=3), prop::collection::vec(kind(), 0..=3)).prop_flat_map(|(a, b)| {
        let rows: Vec<(usize, Row)> = a.into_iter().map(|r| (0, r)).chain(b.into_iter().map(|r| (1, r))).collect();
        Just(rows).prop_shuffle()
    })
}

fn waits(r: Row) -> bool {
    matches!(r, Row::Approval | Row::Reply)
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 512, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr329_one_notice_per_entry_into_waiting(polls in prop::collection::vec(poll(), 1..12)) {
        let ids = ["a", "b"];
        let mut seen = Seen::default();
        // その id が前に出た回に、どれかの行が待ちだったか
        let mut last: [Option<bool>; 2] = [None, None];
        for (t, p) in polls.iter().enumerate() {
            let agents: Vec<Value> = p.iter().map(|(i, r)| row(ids[*i], *r)).collect();
            let out = step(&mut seen, &agents, START);
            for (i, id) in ids.iter().enumerate() {
                let rows: Vec<Row> = p.iter().filter(|(j, _)| *j == i).map(|(_, r)| *r).collect();
                let n = out.iter().filter(|x| x.id == *id).count();
                prop_assert!(n <= 1, "{t}回目に {id} の通知が {n} 個");
                if n == 1 {
                    let now = rows.iter().any(|r| waits(*r));
                    prop_assert!(t > 0 && now && last[i] != Some(true), "{t}回目: {id} は待ちのまま（前の回も待ち）なのに出し直した: {rows:?}");
                }
                if !rows.is_empty() {
                    last[i] = Some(rows.iter().any(|r| waits(*r)));
                }
            }
        }
    }
}
