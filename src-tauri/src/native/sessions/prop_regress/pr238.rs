//! PR #238（#234）: 最初の user の文の from 行を先頭 1MB だけ読んで探していたので、画像を貼った大きな最初の文が 1MB をまたぐと
//! from 行を読めず、子が親につながらなかった（行は書き終わっているのに、読み直しも止まらなかった）
//! 性質: 1MB より前で始まる最初の user の行に from 行があれば、その行が 1MB をまたいでいても、本文が文字列でも配列でも、
//! first_prompt_caller は from 行の呼び手を返す
use super::super::*;
use crate::native::testtree::{tmp, write};
use proptest::prelude::*;

const MB: usize = 1 << 20;

/// 1行目より前に置く、user でない短い行を pre バイトぶん（最後の行で長さを合わせる）
fn filler(pre: usize) -> String {
    let mut s = String::new();
    while s.len() + 200 < pre {
        let n = (pre - s.len() - 60).min(64 * 1024);
        s.push_str(&format!("{{\"type\":\"attachment\",\"data\":\"{}\"}}\n", "z".repeat(n)));
    }
    s
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 24, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr238_from_line_of_a_first_prompt_crossing_1mb(
        pre in 0usize..(MB - 4096),
        over in 1usize..(3 * MB),
        node in "[a-z][a-z0-9-]{0,7}",
        sid8 in "[0-9a-f]{8}",
        role in "[a-z][a-z0-9-]{0,7}",
        wide in any::<bool>(),
        as_array in any::<bool>(),
    ) {
        let root = tmp("pr238");
        let caller = format!("agent:{node}/{sid8}/{role}");
        let head = filler(pre);
        // user の行は 1MB より前で始まり、1MB を over バイト越えて終わる
        let need = MB.saturating_sub(head.len()) + over;
        let body = if wide { "あ".repeat(need / 3 + 1) } else { "x".repeat(need) };
        let text = format!("from {caller} via {node}\n\n{body}");
        let content = if as_array {
            json!([{ "type": "text", "text": format!("from {caller} via {node}\n見て") }, { "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": body } }])
        } else {
            json!(text)
        };
        let line = json!({ "parentUuid": null, "type": "user", "message": { "role": "user", "content": content }, "uuid": "u" }).to_string();
        let p = root.join("s.jsonl");
        write(&p, &format!("{head}{line}\n"));
        prop_assert!(head.len() < MB && head.len() + line.len() >= MB);
        let got = first_prompt_caller(&p);
        let _ = fs::remove_dir_all(&root);
        prop_assert_eq!(got, Some(Some(caller)));
    }
}
