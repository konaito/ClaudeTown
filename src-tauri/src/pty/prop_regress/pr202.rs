//! PR #202（#175）: ログインシェルに PATH を聞くのを1回だけにし、失敗（None）も覚えたので、1回取り損ねるとアプリを開き直すまで
//! claude がアプリの PATH で立った
//! 性質: ログインシェルが何回か続けて PATH を返し損ねても（0 以外で終わる、印が無い、印の間が空、余計な出力だけ）、
//! 聞き直すうちに PATH を返せば、その PATH が取れ、取れた後はシェルをもう起こさない
use super::super::*;
use proptest::prelude::*;
use std::os::unix::fs::PermissionsExt;

#[derive(Clone, Copy, Debug)]
enum Miss {
    Exit1,
    NoMarker,
    EmptyPath,
    Noise,
}

fn miss_line(m: Miss) -> &'static str {
    match m {
        Miss::Exit1 => "exit 1",
        Miss::NoMarker => "printf 'PATH=/x/bin\\n'; exit 0",
        Miss::EmptyPath => "printf '\\n__FC_PATH____FC_PATH__\\n'; exit 0",
        Miss::Noise => "printf 'Last login: today\\n\\033[?1034h'; exit 0",
    }
}

/// n 回目（0 から）に misses[n] の失敗をし、尽きたら path を返すシェルの台本。起こされた回数を count に書く
fn shell(dir: &std::path::Path, misses: &[Miss], path: &str) -> PathBuf {
    let mut body = format!("#!/bin/sh\nn=$(cat '{d}/count' 2>/dev/null || echo 0)\necho $((n+1)) > '{d}/count'\ncase \"$n\" in\n", d = dir.display());
    for (i, m) in misses.iter().enumerate() {
        body.push_str(&format!("  {i}) {} ;;\n", miss_line(*m)));
    }
    body.push_str(&format!("esac\nprintf '\\n__FC_PATH__{path}__FC_PATH__\\n'\n"));
    let sh = dir.join("sh");
    std::fs::write(&sh, body).unwrap();
    std::fs::set_permissions(&sh, std::fs::Permissions::from_mode(0o755)).unwrap();
    sh
}

fn asked(dir: &std::path::Path) -> u32 {
    std::fs::read_to_string(dir.join("count")).ok().and_then(|s| s.trim().parse().ok()).unwrap_or(0)
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 32, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr202_a_failed_login_path_is_asked_again(
        misses in prop::collection::vec(prop::sample::select(vec![Miss::Exit1, Miss::NoMarker, Miss::EmptyPath, Miss::Noise]), 1..4),
        bin in "[a-z]{1,6}",
    ) {
        let dir = std::env::temp_dir().join(format!("fc-prop-pr202-{}-{}", std::process::id(), fastrand::u64(..)));
        std::fs::create_dir_all(&dir).unwrap();
        let want = format!("/fake/{bin}/bin:/usr/bin");
        let sh = shell(&dir, &misses, &want);
        let login: &'static LoginPath = Box::leak(Box::new(LoginPath::new()));
        let mut got = None;
        for _ in 0..(misses.len() + 6) {
            got = login.get(sh.to_str().unwrap(), LOGIN_WAIT, LOGIN_LIMIT);
            if got.is_some() { break; }
            std::thread::sleep(Duration::from_millis(20));
        }
        let n = asked(&dir);
        let again = login.get(sh.to_str().unwrap(), LOGIN_WAIT, LOGIN_LIMIT);
        let n2 = asked(&dir);
        let _ = std::fs::remove_dir_all(&dir);
        prop_assert_eq!(got.as_deref(), Some(want.as_str()), "{} 回の失敗の後に PATH を取れない: {:?}", misses.len(), misses);
        prop_assert_eq!(again.as_deref(), Some(want.as_str()));
        prop_assert_eq!(n2, n, "取れた後もシェルを起こした");
    }
}
