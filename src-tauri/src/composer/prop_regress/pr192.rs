//! PR #192（#173）: 貼り付けの本文から終わりの印だけを外していたので、入れ子の印（ESC[20ESC[201~1~）が外した後に印になって残った
//! 性質: どんな本文でも、貼り付けの印で包んだ列の中で、始まりの印は先頭に1つ、終わりの印は末尾に1つだけになる
use super::super::paste_body;
use proptest::prelude::*;

fn count(hay: &str, needle: &str) -> usize {
    hay.match_indices(needle).count()
}

proptest! {
    #![proptest_config(ProptestConfig { failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr192_paste_markers_only_at_edges(parts in prop::collection::vec(
        prop::sample::select(vec!["\x1b", "[", "2", "0", "1", "~", "\x1b[200~", "\x1b[201~", "a", "あ", "\r", "\n"]),
        0..24,
    )) {
        let body: String = parts.concat();
        let wrapped = format!("\x1b[200~{}\x1b[201~", paste_body(&body));
        prop_assert_eq!(count(&wrapped, "\x1b[200~"), 1);
        prop_assert_eq!(count(&wrapped, "\x1b[201~"), 1);
        prop_assert!(wrapped.starts_with("\x1b[200~"));
        prop_assert!(wrapped.ends_with("\x1b[201~"));
    }
}
