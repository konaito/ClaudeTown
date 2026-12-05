//! PR #259（#249）: cam usage を待つ上限を、cam が各アカウントの使用量を取る curl の上限（-m 5）と同じ5秒にしていたので、
//! curl が止まって控え（usage-cache）の値で答える道に届く前に打ち切り、上限に達した既定のアカウントで claude が立った
//! 性質: cam usage が curl の上限（5秒）を過ぎてから控えの値で best を返しても、その best のプロファイルを選ぶ
use super::super::*;
use proptest::prelude::*;
use std::os::unix::fs::PermissionsExt;

proptest! {
    #![proptest_config(ProptestConfig { cases: 6, failure_persistence: None, ..ProptestConfig::default() })]
    #[test]
    fn pr259_a_cam_answering_after_its_curl_limit_is_waited_for(
        // 待ち（1/10 秒）。curl の上限 5 秒を過ぎてから、控えの値を整えて返す（security、jq、awk の分）までの幅に寄せる
        tenths in prop_oneof![1 => 0u32..50, 3 => 51u32..75],
        name in "[a-z][a-z0-9_-]{0,7}",
    ) {
        let dir = std::env::temp_dir().join(format!("fc-prop-pr259-{}-{}", std::process::id(), fastrand::u64(..)));
        let profiles = dir.join("profiles");
        std::fs::create_dir_all(profiles.join(&name)).unwrap();
        let cam = dir.join("cam");
        let usage = serde_json::json!({ "best": name, "choice": "normal", "next_available": null, "accounts": [] }).to_string();
        std::fs::write(&cam, format!("#!/bin/sh\nsleep {}.{}\necho '{usage}'\n", tenths / 10, tenths % 10)).unwrap();
        std::fs::set_permissions(&cam, std::fs::Permissions::from_mode(0o755)).unwrap();
        let got = pick_uncached(&cam, &profiles, None);
        let _ = std::fs::remove_dir_all(&dir);
        prop_assert_eq!(got, Choice::Profile { name: name.clone(), dir: PathBuf::from(format!("{}/{name}", profiles.display())) }, "{}.{} 秒で返した cam を待たなかった", tenths / 10, tenths % 10);
    }
}
