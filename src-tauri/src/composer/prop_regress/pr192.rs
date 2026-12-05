//! PR #192（#173）: 貼り付けの本文から終わりの印だけを外していたので、入れ子の印（ESC[20ESC[201~1~）が外した後に印になって残った
//! 性質: どんな本文でも、貼り付けの印で包んだ列の中で、始まりの印は先頭に1つ、終わりの印は末尾に1つだけになる
//! 生成: 印の途中に別の文（印を含む）を差し込むことを何段か重ね、入れ子の印を作る。前後に普通の文字と ESC も足す
use super::super::paste_body;
use proptest::prelude::*;

const MARKERS: [&str; 2] = ["\x1b[200~", "\x1b[201~"];

fn count(hay: &str, needle: &str) -> usize {
    hay.match_indices(needle).count()
}

/// 印 m の p 文字目に s を差し込む。p は印の長さで丸める
fn nest(s: &str, m: &str, p: usize) -> String {
    let p = p % (m.len() + 1);
    format!("{}{}{}", &m[..p], s, &m[p..])
}

fn body() -> impl Strategy<Value = String> {
    let filler = prop::collection::vec(prop::sample::select(vec!["a", "あ", "\r", "\n", "\x1b", "[", "~"]), 0..4)
        .prop_map(|v| v.concat());
    (
        filler.clone(),
        prop::sample::select(MARKERS.to_vec()),
        prop::collection::vec((prop::sample::select(MARKERS.to_vec()), 0usize..8), 0..4),
        filler,
    )
        .prop_map(|(head, first, layers, tail)| {
            let mut s = first.to_string();
            for (m, p) in layers {
                s = nest(&s, m, p);
            }
            format!("{head}{s}{tail}")
        })
}

proptest! {
    #![proptest_config(ProptestConfig { failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr192_paste_markers_only_at_edges(body in body()) {
        let wrapped = format!("\x1b[200~{}\x1b[201~", paste_body(&body));
        prop_assert_eq!(count(&wrapped, "\x1b[200~"), 1);
        prop_assert_eq!(count(&wrapped, "\x1b[201~"), 1);
        prop_assert!(wrapped.starts_with("\x1b[200~"));
        prop_assert!(wrapped.ends_with("\x1b[201~"));
    }
}
