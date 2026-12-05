// pty_ops の領域の不変条件（#352）。docs/invariants.md を見る
// 対象は pty.rs、terminal.rs、session_ops.rs、switch.rs、dialog.rs、composer.rs、attach.rs、account.rs。
// 断片の記号は INV-PTY-<番号>。試験の名前の頭は inv_。反例を固定する試験は inv_counterexample_issue_<番号>_ で始まり、
// 今の違反を「通る形」で残している。直したら落ちるので、直す人が期待を入れ替える
#[allow(unused_imports)]
use crate::*;

#[cfg(test)]
mod tests {
    use crate::pty;
    use proptest::prelude::*;
    use proptest::test_runner::{Config, RngSeed};
    use std::path::PathBuf;
    use std::time::{Duration, Instant};

    /// seed を固定し、失敗の記録をファイルに残さない設定
    fn cfg(cases: u32, seed: u64) -> Config {
        Config { cases, rng_seed: RngSeed::Fixed(seed), failure_persistence: None, ..Config::default() }
    }

    // ---------- 台帳の ids（note_ids、INV-PTY-01〜03） ----------

    /// 台帳の端末の (pid, ids, cur) を作る。最初の id は起動のときの id
    fn table(n: u32) -> Vec<(u32, Vec<String>, String)> {
        (1..=n).map(|p| (p, vec![format!("s{p}")], format!("s{p}"))).collect()
    }

    fn apply(t: &mut [(u32, Vec<String>, String)], rows: &[(String, u32)]) -> bool {
        let mut procs: Vec<(u32, &mut Vec<String>, &mut String)> = t.iter_mut().map(|(p, ids, cur)| (*p, ids, cur)).collect();
        pty::note_rows(&mut procs, rows)
    }

    /// 一覧の1回分の行。id は s1〜s6、pid は 0〜5（0 と台帳の数より大きい pid は台帳に無い、よその端末）
    fn rounds() -> impl Strategy<Value = (u32, Vec<Vec<(String, u32)>>)> {
        (1u32..=4).prop_flat_map(|n| {
            let row = (1u32..=6, 0u32..=5).prop_map(|(i, p)| (format!("s{i}"), p));
            (Just(n), prop::collection::vec(prop::collection::vec(row, 0..=5), 1..=8))
        })
    }

    /// INV-PTY-01: note_ids をどう呼んでも、各端末の ids は空にならず、cur は ids に入り、ids に同じ id が2つ入らない。
    /// list() は ids[0] を引き、persist は cur を台帳に書くので、どれかが破れると一覧と台帳がずれる
    #[test]
    fn inv_note_rows_keeps_cur_in_ids_and_ids_nonempty() {
        proptest!(cfg(2000, 0x352_0001), |((n, rs) in rounds())| {
            let mut t = table(n);
            for rows in &rs {
                let before: Vec<String> = t.iter().map(|x| x.2.clone()).collect();
                let changed = apply(&mut t, rows);
                let after: Vec<String> = t.iter().map(|x| x.2.clone()).collect();
                // cur が変わったのに台帳を書き直さない（false を返す）ことは無い。行き来して元に戻った回は true のこともある（書き直しが1回余るだけ）
                prop_assert!(before == after || changed);
                for (_, ids, cur) in &t {
                    prop_assert!(!ids.is_empty());
                    prop_assert!(ids.contains(cur), "cur {} が ids {:?} に無い", cur, ids);
                    let mut u = ids.clone();
                    u.sort();
                    u.dedup();
                    prop_assert_eq!(u.len(), ids.len(), "ids {:?} に重なりがある", ids);
                }
            }
        });
    }

    /// INV-PTY-02（反例、#ISSUE_IDS）: 1つの id は台帳の1つの端末の ids にだけ入る、が破れる。
    /// 端末 Z で `/resume <端末 X の id>` を打つと、一覧に (x, X の pid) と (x, Z の pid) が並ぶ。cur は外さない決まり（#174）なので、
    /// x は X と Z の両方の ids に残る。pid_of は HashMap の find なので、x の送信、承認、停止、画面がどちらの端末に当たるかは HashMap の順で決まる。
    /// 直したらこの試験は落ちる。直す人は期待を「x は1つの端末にだけ入る」に入れ替える
    #[test]
    fn inv_counterexample_issue_ids_one_id_on_two_terminals() {
        let mut t = table(2);
        apply(&mut t, &[("s1".into(), 1), ("s1".into(), 2)]);
        let holders: Vec<u32> = t.iter().filter(|(_, ids, _)| ids.contains(&"s1".to_string())).map(|(p, _, _)| *p).collect();
        assert_eq!(holders, vec![1, 2], "今は s1 が2つの端末に入る（直したら1つになる）");
        // 次の回の一覧でも外れない（どちらも cur が s1）
        apply(&mut t, &[("s1".into(), 1), ("s1".into(), 2)]);
        assert_eq!(t.iter().filter(|(_, ids, _)| ids.contains(&"s1".to_string())).count(), 2);
    }

    // ---------- 代役の claude（本物の PTY） ----------

    struct StandIn {
        id: String,
        dir: PathBuf,
    }

    /// 代役を立てる。錠は呼ぶ側が取る（NATIVE_TEST_LOCK、BIN_LOCK の順）。script の __DIR__ は代役の置き場所
    fn stand_in(tag: &str, script: &str) -> StandIn {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("fc-inv-pty-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let bin = dir.join("claude");
        std::fs::write(&bin, script.replace("__DIR__", &dir.to_string_lossy())).unwrap();
        std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755)).unwrap();
        unsafe { std::env::set_var("FC_CLAUDE_BIN", &bin) };
        let r = pty::spawn(dir.to_str().unwrap(), None, &[], 80, 24, || {});
        unsafe { std::env::remove_var("FC_CLAUDE_BIN") };
        StandIn { id: r.unwrap()["id"].as_str().unwrap().to_string(), dir }
    }

    fn stop(id: &str) {
        let _ = pty::kill(id);
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_secs(5) && pty::owns(id) {
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    fn wait_file(p: &std::path::Path) {
        let t0 = Instant::now();
        while !p.exists() {
            assert!(t0.elapsed() < Duration::from_secs(5), "{} が出ない", p.display());
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    /// INV-PTY-02 の実物での再現。代役を2体立て、Z の pid の行に X の id が見えたら、台帳の2つの端末が X の id を持つ
    #[test]
    fn inv_counterexample_issue_ids_one_id_on_two_terminals_real_pty() {
        let _n = crate::NATIVE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _b = pty::BIN_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let x = stand_in("dup-x", "#!/bin/sh\nexec cat\n");
        let z = stand_in("dup-z", "#!/bin/sh\nexec cat\n");
        let (px, pz) = (pty::pid_of_id(&x.id).unwrap(), pty::pid_of_id(&z.id).unwrap());
        // 端末 Z で /resume して X の id になった。X もまだ同じ id で動いている
        pty::note_ids(&[(x.id.clone(), px), (x.id.clone(), pz)]);
        let holders: Vec<u32> = pty::list().into_iter().filter(|i| i.ids.contains(&x.id)).map(|i| i.pid).collect();
        let picked = pty::pid_of_id(&x.id);
        // z は Z にだけ入っているので先に Z を止める。その後の x は X だけを指す
        stop(&z.id);
        stop(&x.id);
        let mut h = holders.clone();
        h.sort();
        let mut want = vec![px, pz];
        want.sort();
        assert_eq!(h, want, "今は X の id が2つの端末に入る（直したら1つになる）");
        assert!(picked == Some(px) || picked == Some(pz));
        let _ = std::fs::remove_dir_all(&x.dir);
        let _ = std::fs::remove_dir_all(&z.dir);
    }

    // ---------- 出力の文字列（utf8_stream、replay_text、keep_tail、INV-PTY-04〜06） ----------

    /// UTF-8 の文字列とこわれたバイトを混ぜたバイト列
    fn bytes() -> impl Strategy<Value = Vec<u8>> {
        let piece = prop_oneof![
            4 => "\\PC{0,6}".prop_map(|s: String| s.into_bytes()),
            1 => prop::collection::vec(any::<u8>(), 0..4),
            1 => prop::sample::select(vec![vec![0xE3u8], vec![0xE3, 0x81], vec![0xF0, 0x9F], vec![0xF0, 0x9F, 0x98], vec![0x80], vec![0xC0, 0xAF], vec![0xED, 0xA0, 0x80]]),
        ];
        prop::collection::vec(piece, 0..12).prop_map(|v| v.concat())
    }

    /// バイト列を、cuts で決まる位置で切る（届く分け方）
    fn split<'a>(b: &'a [u8], cuts: &[usize]) -> Vec<&'a [u8]> {
        let mut at: Vec<usize> = cuts.iter().map(|c| c % (b.len() + 1)).collect();
        at.sort();
        let mut out = vec![];
        let mut from = 0;
        for c in at.into_iter().chain([b.len()]) {
            out.push(&b[from..c]);
            from = c;
        }
        out
    }

    /// INV-PTY-04: どう分けて届いても、utf8_stream の出力をつなぎ、最後に残った carry を lossy で解いたものは、全体を lossy で解いたものと同じ。
    /// carry は毎回3バイト以下（書きかけの1文字だけ）
    #[test]
    fn inv_utf8_stream_chunks_join_to_the_whole() {
        proptest!(cfg(3000, 0x352_0004), |(b in bytes(), cuts in prop::collection::vec(any::<usize>(), 0..8))| {
            let mut carry = vec![];
            let mut out = String::new();
            for part in split(&b, &cuts) {
                out.push_str(&pty::utf8_stream(&mut carry, part));
                prop_assert!(carry.len() <= 3, "carry {:?}", carry);
            }
            out.push_str(&String::from_utf8_lossy(&carry));
            prop_assert_eq!(out, String::from_utf8_lossy(&b).into_owned());
        });
    }

    /// INV-PTY-05: 出力の末尾を keep バイトまで持つ（keep_tail）と、持っている分はつないだ全体の末尾 min(keep, 全体) バイトと同じ。
    /// 正しい UTF-8 の出力なら、replay_text はその文字列の末尾で、捨てるのは切り詰めで途中から始まった1文字（3バイト以下）だけ
    #[test]
    fn inv_kept_tail_and_replay_are_a_suffix() {
        proptest!(cfg(2000, 0x352_0005), |(s in "\\PC{0,40}", cuts in prop::collection::vec(any::<usize>(), 0..6), keep in 1usize..64)| {
            let b = s.as_bytes();
            let mut out = vec![];
            for part in split(b, &cuts) {
                pty::keep_tail(&mut out, part, keep);
                prop_assert!(out.len() <= keep);
            }
            let want = &b[b.len().saturating_sub(keep)..];
            prop_assert_eq!(&out[..], want);
            let r = pty::replay_text(&out);
            prop_assert!(s.ends_with(&r), "replay {:?} が {:?} の末尾でない", r, s);
            prop_assert!(out.len() - r.len() <= 3);
        });
    }

    /// INV-PTY-06（反例、#ISSUE_REPLAY）: 端末を開いた画面に送る replay と、その後の data をつなぐと、claude の出力と同じになる、が破れる。
    /// subscribe は carry を空にし、replay_text は末尾の書きかけの文字も lossy で U+FFFD にする。1文字が2回の read に分かれて届き、
    /// その間に画面が開くと、replay の末尾と data の頭がそれぞれ U+FFFD になる。
    /// ここでは、全部の切れ目で今の振る舞いを固定する（文字の境目なら一致、文字の途中なら一致しない）。直したらこの試験は落ちる。
    /// 直す人は期待を「どこで切っても一致する」に入れ替える
    #[test]
    fn inv_counterexample_issue_replay_split_char_at_subscribe() {
        let text = "aあ😀é\u{1b}[0mz";
        let b = text.as_bytes();
        for k in 0..=b.len() {
            // subscribe と同じ順: replay は持っている分、carry は空から、続きは data
            let mut carry = vec![];
            let joined = pty::replay_text(&b[..k]) + &pty::utf8_stream(&mut carry, &b[k..]);
            if text.is_char_boundary(k) {
                assert_eq!(joined, text, "k={k}");
            } else {
                assert_ne!(joined, text, "k={k}: 直ったのなら、期待を入れ替える");
                assert!(joined.contains('\u{FFFD}'));
            }
        }
    }

    /// INV-PTY-06 の実物での再現。代役が「あ」の頭の2バイトを書いて止まり、その間に画面が開き、続きの1バイトが data で届く
    #[test]
    fn inv_counterexample_issue_replay_split_char_at_subscribe_real_pty() {
        let _n = crate::NATIVE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _b = pty::BIN_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let script = "#!/bin/sh\nprintf '[\\343\\201'\n: > '__DIR__/half'\nwhile [ ! -f '__DIR__/go' ]; do sleep 0.02; done\nprintf '\\202]'\nexec sleep 30\n";
        let s = stand_in("split", script);
        wait_file(&s.dir.join("half"));
        // 読み手が頭の2バイトを持つまで待つ
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_secs(3) && !pty::screen_text(&s.id).unwrap_or_default().contains('[') {
            std::thread::sleep(Duration::from_millis(20));
        }
        std::thread::sleep(Duration::from_millis(100));
        let (tx, rx) = std::sync::mpsc::channel();
        pty::subscribe(&s.id, 1, tx).unwrap();
        std::fs::write(s.dir.join("go"), "").unwrap();
        let mut seen = String::new();
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_secs(3) && !seen.contains(']') {
            if let Ok(o) = rx.recv_timeout(Duration::from_millis(50)) {
                match o {
                    pty::TermOut::Text(t) => seen.push_str(&t),
                    pty::TermOut::Event(ev, v) if ev == "replay" => seen.push_str(v["s"].as_str().unwrap_or("")),
                    pty::TermOut::Event(..) => {}
                }
            }
        }
        // vt100 の画面（同じバイトを続けて解く）には「あ」が出る
        let screen = pty::screen_text(&s.id).unwrap_or_default();
        stop(&s.id);
        let _ = std::fs::remove_dir_all(&s.dir);
        assert!(screen.contains("[あ]"), "画面 {screen:?}");
        assert!(seen.contains("[\u{FFFD}\u{FFFD}]"), "今は replay と data の継ぎ目で「あ」が2つの U+FFFD になる（直したら「[あ]」になる）: {seen:?}");
    }

    /// INV-PTY-07: 端末の画面（vt100）は、どんなバイト列と大きさの変更（2〜1000、resize の範囲）でも panic しない。
    /// read_loop は台帳の錠の中で screen.process を呼ぶので、panic するとその端末の読み手が止まる（錠は poison を外して使い続ける）
    #[test]
    fn inv_vt100_screen_does_not_panic() {
        let token = prop_oneof![
            3 => prop::collection::vec(any::<u8>(), 0..8),
            2 => prop::sample::select(vec![
                b"\x1b[".to_vec(), b"\x1b]".to_vec(), b"\x1bP".to_vec(), b"\x07".to_vec(), b"\x1b\\".to_vec(), b";".to_vec(),
                b"999999".to_vec(), b"65535".to_vec(), b"0".to_vec(), b"H".to_vec(), b"J".to_vec(), b"K".to_vec(), b"r".to_vec(),
                b"L".to_vec(), b"M".to_vec(), b"@".to_vec(), b"P".to_vec(), b"X".to_vec(), b"S".to_vec(), b"T".to_vec(),
                b"?1049h".to_vec(), b"?1049l".to_vec(), b"?25l".to_vec(), b"\r\n".to_vec(), b"\t".to_vec(), "あ😀".as_bytes().to_vec(),
                b"\x1b7".to_vec(), b"\x1b8".to_vec(), b"\x1bM".to_vec(), b"\x1bD".to_vec(), b"\x1bc".to_vec(), b"\x08".to_vec(),
            ]),
        ];
        let op = prop_oneof![
            8 => prop::collection::vec(token, 0..40).prop_map(|v| -> Result<(u16, u16), Vec<u8>> { Err(v.concat()) }),
            1 => (2u16..=1000, 2u16..=1000).prop_map(|x| -> Result<(u16, u16), Vec<u8>> { Ok(x) }),
        ];
        // debug の組み立てでは 1000x1000 の画面の読み出しが重いので、件数を抑え、画面の文字は最後に1回読む（screen_text と同じ読み方）
        proptest!(cfg(64, 0x352_0007), |(start in (2u16..=300, 2u16..=200), ops in prop::collection::vec(op, 1..12))| {
            let mut p = pty::new_screen(start.0, start.1);
            for o in &ops {
                match o {
                    Err(b) => p.process(b),
                    Ok((cols, rows)) => {
                        let nz = |v: u16| std::num::NonZeroU16::new(v).unwrap();
                        p.set_size(nz(*rows), nz(*cols));
                    }
                }
            }
            let sc = p.screen();
            let cols = sc.size().1.get();
            let _ = sc.rows(0, cols).count();
        });
    }

    // ---------- 書き込みの詰まり（write_unless_stuck、INV-PTY-08） ----------

    /// INV-PTY-08（反例、#ISSUE_STUCK）: write_unless_stuck が「詰まっている」（Ok(Some)）を返したら、その文は後から端末に届かない、が破れる。
    /// 書き手のスレッドは錠を取った直後に1回だけ give_up を見る。前の書き込みが済んで PTY の入力の欄がちょうど埋まったところで書くと、
    /// 自分の write が詰まり、stalled_for はその自分の詰まりを数えて Some を返す。claude が読み始めると、その文（止めるボタンなら Esc）が遅れて届く。
    /// 代役は raw にして読まずに待つ。1バイトずつ書き、初めて Some が返った回の1バイトも、代役が読み始めた後に届くのを見る。
    /// 直したらこの試験は落ちる。直す人は期待を「Some を返した回の分は届かない」に入れ替える
    #[test]
    fn inv_counterexample_issue_stuck_write_still_arrives_real_pty() {
        let _n = crate::NATIVE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _b = pty::BIN_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let script = "#!/bin/sh\nstty raw -echo\n: > '__DIR__/ready'\nwhile [ ! -f '__DIR__/go' ]; do sleep 0.02; done\nexec cat > '__DIR__/got'\n";
        let s = stand_in("stuck", script);
        wait_file(&s.dir.join("ready"));
        let mut ok = 0usize;
        let mut stuck_at = None;
        for i in 0..100_000 {
            match pty::write_unless_stuck(&s.id, "a", Duration::from_millis(300)) {
                Ok(None) => ok += 1,
                Ok(Some(_)) => {
                    stuck_at = Some(i);
                    break;
                }
                Err(e) => panic!("書けなかった: {e}"),
            }
        }
        assert!(stuck_at.is_some(), "PTY の入力の欄が埋まらなかった");
        // 詰まっている間に次を書こうとすると、並ばずにすぐ Some を返し、書かない（ここは決まりどおり）
        assert!(matches!(pty::write_unless_stuck(&s.id, "Z", Duration::from_millis(300)), Ok(Some(_))));
        std::fs::write(s.dir.join("go"), "").unwrap();
        let t0 = Instant::now();
        let got = loop {
            let got = std::fs::read_to_string(s.dir.join("got")).unwrap_or_default();
            if got.len() > ok || t0.elapsed() > Duration::from_secs(5) {
                std::thread::sleep(Duration::from_millis(200));
                break std::fs::read_to_string(s.dir.join("got")).unwrap_or_default();
            }
            std::thread::sleep(Duration::from_millis(50));
        };
        stop(&s.id);
        let _ = std::fs::remove_dir_all(&s.dir);
        assert!(!got.contains('Z'), "並ばずに返した Z は届かない");
        assert_eq!(got.len(), ok + 1, "今は Some を返した回の「a」も後から届く（直したら {ok} バイトになる）");
    }

    // ---------- 台帳のファイルの形（INV-PTY-09） ----------

    fn entry() -> impl Strategy<Value = pty::Entry> {
        ("\\PC{0,12}", "\\PC{0,20}", proptest::option::of("\\PC{0,8}"), any::<u16>(), any::<u16>(), any::<u64>())
            .prop_map(|(id, cwd, name, cols, rows, started_at)| pty::Entry { id, cwd, name, cols, rows, started_at })
    }

    /// INV-PTY-09: persist が書く形（{"version":1,"terminals":[…]}）は read_ledger で同じ中身に戻る。
    /// 古い形（name、cols、rows、startedAt が無い）と、知らない欄が足された新しい形も読める（安定版と開発版が同じファイルを読む）
    #[test]
    fn inv_ledger_round_trips_and_reads_old_and_new_shapes() {
        let dir = std::env::temp_dir().join(format!("fc-inv-ledger-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("terminals.json");
        proptest!(cfg(500, 0x352_0009), |(list in prop::collection::vec(entry(), 0..5))| {
            // persist と同じ書き方
            let body = serde_json::to_string_pretty(&serde_json::json!({ "version": 1, "terminals": list })).unwrap();
            std::fs::write(&path, body).unwrap();
            prop_assert_eq!(pty::read_ledger(&path), list.clone());
            // 知らない欄が足された形（新しい版が書いたもの）
            let newer: Vec<serde_json::Value> = list.iter().map(|e| { let mut v = serde_json::to_value(e).unwrap(); v["future"] = serde_json::json!({ "x": 1 }); v }).collect();
            std::fs::write(&path, serde_json::json!({ "version": 2, "terminals": newer, "more": true }).to_string()).unwrap();
            prop_assert_eq!(pty::read_ledger(&path), list.clone());
            // 古い形（id と cwd だけ）
            let old: Vec<serde_json::Value> = list.iter().map(|e| serde_json::json!({ "id": e.id, "cwd": e.cwd })).collect();
            std::fs::write(&path, serde_json::json!({ "version": 1, "terminals": old }).to_string()).unwrap();
            let got = pty::read_ledger(&path);
            prop_assert_eq!(got.len(), list.len());
            for (g, e) in got.iter().zip(&list) {
                prop_assert_eq!((&g.id, &g.cwd, &g.name, g.cols, g.rows, g.started_at), (&e.id, &e.cwd, &None, 120, 40, 0));
            }
        });
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// INV-PTY-10（反例、#ISSUE_SIZE）: 端末が落ち着いた（書き直しの途中でない）とき、terminals.json は今の端末の一覧と同じ、が大きさで破れる。
    /// resize は台帳を書き直さないので、cols と rows は起動のときの値のまま残り、次の起動の立て直しはその大きさで立てる。
    /// 直したらこの試験は落ちる。直す人は期待を「resize の後は新しい大きさ」に入れ替える
    #[test]
    fn inv_counterexample_issue_size_resize_does_not_reach_the_ledger_real_pty() {
        let _n = crate::NATIVE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _b = pty::BIN_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!("fc-inv-ledger-size-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let ledger = dir.join("terminals.json");
        pty::open_ledger(ledger.clone());
        let s = stand_in("size", "#!/bin/sh\nexec cat\n");
        pty::resize(&s.id, 132, 50).unwrap();
        let live = pty::size_of(&s.id);
        let written = pty::read_ledger(&ledger).into_iter().find(|e| e.id == s.id).map(|e| (e.cols, e.rows));
        stop(&s.id);
        pty::close_ledger_for_test();
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&s.dir);
        assert_eq!(live, Some((132, 50)));
        assert_eq!(written, Some((80, 24)), "今は resize が台帳に届かない（直したら 132x50 になる）");
    }

    /// INV-PTY-18（反例、#ISSUE_CLOSE）: 画面から閉じた端末は台帳から外れる（pty.rs 10〜11 行のコメント）、が破れる。
    /// kill は SIGHUP を送るだけで、表から外して台帳を書き直すのは、claude が終わって 200ms 待った後のスレッド。
    /// その前にアプリを終える（kill_all の begin_shutdown）と、その書き直しは書かれず、閉じた端末が台帳に残って次の起動で立て直される。
    /// invariants/tla/PtyLedger_Counterexample.tla と同じ手順を実物で流す。直したらこの試験は落ちる。直す人は期待を「台帳に無い」に入れ替える
    #[test]
    fn inv_counterexample_issue_close_closed_terminal_survives_quit_real_pty() {
        let _n = crate::NATIVE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let _b = pty::BIN_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let dir = std::env::temp_dir().join(format!("fc-inv-ledger-close-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let ledger = dir.join("terminals.json");
        pty::open_ledger(ledger.clone());
        let s = stand_in("close", "#!/bin/sh\nexec cat\n");
        let listed = pty::read_ledger(&ledger).iter().any(|e| e.id == s.id);
        // 画面から閉じ、すぐアプリを終える
        pty::kill(&s.id).unwrap();
        pty::begin_shutdown_for_test();
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_secs(5) && pty::owns(&s.id) {
            std::thread::sleep(Duration::from_millis(50));
        }
        std::thread::sleep(Duration::from_millis(200));
        let gone = !pty::owns(&s.id);
        let kept = pty::read_ledger(&ledger).iter().any(|e| e.id == s.id);
        pty::close_ledger_for_test();
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&s.dir);
        assert!(listed && gone);
        assert!(kept, "今は閉じた端末が台帳に残る（直したら残らない）");
    }

    // ---------- 起動の判定（gate_of と first_seen、INV-PTY-11） ----------

    /// INV-PTY-11（反例、#ISSUE_GATE）: 同じ起動（同じ pid と started_at）の中で一度送れる（Ready）になったら、起動中（Booting）に戻らない、が破れる。
    /// 起動の印を初めて見た時刻（FIRST_SEEN）を session id で覚えるので、/clear や計画の承認で id が変わると、同じ claude なのに3秒 Booting に戻る。
    /// その間のチャット欄の送信は預かりになり、カードには「起動中。起動したら届ける」と出る。
    /// gate と同じ順に、実物の first_seen と gate_of を呼ぶ。直したらこの試験は落ちる。直す人は期待を Ready に入れ替える
    #[test]
    fn inv_counterexample_issue_gate_booting_again_after_id_change() {
        use crate::composer::{first_seen, gate_of, Gate};
        let started = 1_000_000u64;
        let old = format!("inv-gate-old-{}", std::process::id());
        let new = format!("inv-gate-new-{}", std::process::id());
        let gate = |id: &str, now: u64| gate_of(None, true, started, first_seen(id, started, now), now);
        assert_eq!(gate(&old, started + 500), Gate::Booting);
        assert_eq!(gate(&old, started + 4000), Gate::Ready);
        assert_eq!(gate(&old, started + 60_000), Gate::Ready);
        // /clear で id が変わった。同じ claude（started は同じ）
        assert_eq!(gate(&new, started + 60_000), Gate::Booting, "今は id が変わると Booting に戻る（直したら Ready になる）");
        assert_eq!(gate(&new, started + 63_000), Gate::Ready);
    }

    /// INV-PTY-12: gate_of は、印を初めて見た時刻を同じに渡す限り、時刻が進んで Ready から Booting に戻らず、
    /// 承認待ち（waiting_permission）なら必ず Refused で、印が無ければ Ready にならない
    #[test]
    fn inv_gate_of_is_monotone_for_one_first_seen() {
        use crate::composer::{gate_of, Gate};
        proptest!(cfg(3000, 0x352_0012), |(started in 0u64..1_000_000, seen in proptest::option::of(0u64..1_100_000), hooked in any::<bool>(),
                                          state in prop::sample::select(vec!["", "idle", "running", "waiting_permission"]),
                                          last in proptest::option::of(0u64..1_100_000), t in 0u64..1_200_000, dt in 0u64..100_000)| {
            let row = serde_json::json!({ "state": state, "startedAt": started, "lastActivityAt": last });
            let row = (!state.is_empty()).then_some(&row);
            let a = gate_of(row, hooked, started, seen, t);
            let b = gate_of(row, hooked, started, seen, t + dt);
            if state == "waiting_permission" {
                prop_assert!(matches!(a, Gate::Refused(_)));
            }
            let marked = hooked || row.is_some_and(|_| last.unwrap_or(0) > started);
            if !marked {
                prop_assert_ne!(&a, &Gate::Ready);
            }
            if a == Gate::Ready {
                prop_assert_eq!(b, Gate::Ready);
            }
        });
    }

    // ---------- 切り替えの予約（switch::can_apply、INV-PTY-13） ----------

    /// INV-PTY-13: 承認待ちと起動前には何も当てず、権限モードは待機中（idle）だけで当てる。入力の全部（種類3 × 状態4 × 起動2）を数え上げる
    #[test]
    fn inv_switch_can_apply_all_cases() {
        let mut n = 0;
        for what in ["model", "effort", "mode"] {
            for status in ["busy", "waiting", "idle", ""] {
                for ready in [false, true] {
                    let ok = crate::switch::can_apply(what, status, ready);
                    let want = ready && status != "waiting" && (what != "mode" || status == "idle");
                    assert_eq!(ok, want, "{what} {status} {ready}");
                    if status == "waiting" || !ready {
                        assert!(!ok);
                    }
                    n += 1;
                }
            }
        }
        assert_eq!(n, 24);
    }

    // ---------- 起動の引数とアカウント（INV-PTY-14、15） ----------

    /// INV-PTY-14: start_args が Ok なら、引数は「--model、--permission-mode、--effort のどれか」と「- で始まらず空白を含まない値」の組だけで、
    /// 各旗は1回まで。claude に別の旗が混ざらない
    #[test]
    fn inv_start_args_are_flag_value_pairs() {
        let s = || proptest::option::of(prop_oneof![Just(String::new()), Just(" auto ".to_string()), Just("high".to_string()), Just("opus".to_string()), "\\PC{0,10}"]);
        proptest!(cfg(3000, 0x352_0014), |(model in s(), mode in s(), effort in s())| {
            let Ok(a) = pty::start_args(model.as_deref(), mode.as_deref(), effort.as_deref()) else { return Ok(()) };
            prop_assert_eq!(a.len() % 2, 0);
            let mut flags = vec![];
            for p in a.chunks(2) {
                prop_assert!(["--model", "--permission-mode", "--effort"].contains(&p[0].as_str()));
                prop_assert!(!flags.contains(&p[0]));
                flags.push(p[0].clone());
                prop_assert!(!p[1].is_empty() && !p[1].starts_with('-') && !p[1].chars().any(char::is_whitespace), "値 {:?}", p[1]);
            }
        });
    }

    /// INV-PTY-15: cam usage の best がどんな文字列でも、choose が Profile を返すなら、置き場所は profiles のすぐ下で、名前は cam の決まり（英小文字で始まり、英小文字、数字、_、-）に合う。
    /// 名前に / や .. があっても、CLAUDE_CONFIG_DIR が profiles の外を指さない
    #[test]
    fn inv_account_choose_stays_under_profiles() {
        let name = prop_oneof![Just("../etc".to_string()), Just("a/b".to_string()), Just("..".to_string()), Just("main".to_string()), "[a-z][a-z0-9_-]{0,6}", "\\PC{0,8}"];
        proptest!(cfg(3000, 0x352_0015), |(best in name, exists in any::<bool>())| {
            let profiles = std::path::Path::new("/tmp/fc-inv-profiles");
            let out = serde_json::json!({ "choice": "best", "best": best }).to_string();
            match crate::account::choose(&out, profiles, |_| exists) {
                crate::account::Choice::Profile { name, dir } => {
                    prop_assert_eq!(dir.parent(), Some(profiles));
                    prop_assert_eq!(dir.file_name().and_then(|n| n.to_str()), Some(name.as_str()));
                    let mut c = name.chars();
                    prop_assert!(c.next().is_some_and(|f| f.is_ascii_lowercase()));
                    prop_assert!(c.all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || x == '_' || x == '-'));
                }
                crate::account::Choice::Default { name } => prop_assert!(!exists && !name.contains('/')),
                _ => {}
            }
        });
    }

    // ---------- 添付の名前（attach::civil、INV-PTY-16） ----------

    /// INV-PTY-16: civil（1970-01-01 からの日数 → 年月日）は、1日ずつ暦を数えた結果と、1970-01-01 から 2399-12-31 までの全日で一致する
    #[test]
    fn inv_civil_matches_a_day_by_day_calendar() {
        let leap = |y: i64| (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
        let month_len = |y: i64, m: u32| match m { 1 | 3 | 5 | 7 | 8 | 10 | 12 => 31, 4 | 6 | 9 | 11 => 30, _ => if leap(y) { 29 } else { 28 } };
        let (mut y, mut m, mut d) = (1970i64, 1u32, 1u32);
        let mut days = 0u64;
        while y < 2400 {
            assert_eq!(crate::attach::civil(days), (y, m, d), "days={days}");
            days += 1;
            d += 1;
            if d > month_len(y, m) {
                d = 1;
                m += 1;
                if m > 12 {
                    m = 1;
                    y += 1;
                }
            }
        }
        assert_eq!(days, 157_054);
    }

    // ---------- UUID（pty::new_uuid、INV-PTY-17） ----------

    /// INV-PTY-17: new_uuid は 8-4-4-4-12 の小文字の16進で、版は 4、variant は 8、9、a、b のどれか（claude の --session-id が受ける形）
    #[test]
    fn inv_new_uuid_shape() {
        for _ in 0..20_000 {
            let u = pty::new_uuid();
            let parts: Vec<&str> = u.split('-').collect();
            assert_eq!(parts.iter().map(|p| p.len()).collect::<Vec<_>>(), vec![8, 4, 4, 4, 12], "{u}");
            assert!(u.chars().all(|c| c == '-' || c.is_ascii_digit() || ('a'..='f').contains(&c)), "{u}");
            assert_eq!(&u[14..15], "4");
            assert!(matches!(&u[19..20], "8" | "9" | "a" | "b"));
        }
    }
}
