#!/usr/bin/env bash
# 過去の不具合の property test（#351）が、直す前のコードで落ち、直した後のコードで通るかを確かめる
# 確かめ用の worktree で修正の親（before）と修正（after）を順に checkout し、試験ファイル1本だけを足して走らせる
# 古いコミットの全試験や、scripts/release-stable.sh のような外へ書く台本は走らせない
#
# 使い方:
#   TS:   scripts/prop-before.sh ts <key> <before> <after> <試験ファイル>
#   Rust: scripts/prop-before.sh rs <key> <before> <after> <試験ファイル> <親モジュールのファイル>
#     試験ファイルは src-tauri/src/<mod>/prop_regress/<名前>.rs の形。親モジュールに `#[cfg(test)] mod prop_regress;` を足し、
#     prop_regress/mod.rs はその1本だけを読む形で書く。cargo test は <名前> で絞る
# 環境変数:
#   BEFORE_WT    確かめ用の worktree（既定 ~/Documents/family-computing.wt/351-before）。並行するときは呼ぶ人ごとに分ける
#   OLD_TEST     古いコミットの API に合わせて書き換えた試験ファイル（省くと <試験ファイル> をそのまま使う）。使ったら結果に印が付く
#   OLD_MOD      古いコミットでの親モジュールのファイル（lib.rs から分ける前など）。省くと <親モジュールのファイル>
#   OLD_TEST_DEST 古いコミットに置く先（モジュールの場所が違うとき）。省くと <試験ファイル> と同じパス
#   SIDES        before after のどちらを走らせるか（既定 "before after"）
#   ARTIFACTS    証拠の置き場（既定 ~/Documents/family-computing/artifacts/351/before）
# 結果: $ARTIFACTS/<key>.<side>.log に全文、$ARTIFACTS/results.tsv に1行（key side commit 判定 終了コード 書き換えの有無）
# 判定: failed-property（生成した入力の反例が出た）、passed、build-failed（組めない・読み込めない）、failed-other（反例の出ない失敗）
set -uo pipefail

lang=${1:?ts か rs}
key=${2:?key}
before=${3:?before}
after=${4:?after}
test_file=${5:?試験ファイル}
mod_file=${6:-}

root=$(git rev-parse --show-toplevel)
wt=${BEFORE_WT:-$HOME/Documents/family-computing.wt/351-before}
art=${ARTIFACTS:-$HOME/Documents/family-computing/artifacts/351/before}
sides=${SIDES:-before after}
mkdir -p "$art"

if [ ! -d "$wt" ]; then
  git -C "$root" worktree add --detach "$wt" "$before" >/dev/null 2>&1 || { echo "worktree を作れない: $wt" >&2; exit 2; }
fi

src_test="$root/$test_file"
[ -f "$src_test" ] || { echo "試験ファイルが無い: $src_test" >&2; exit 2; }
old_test=${OLD_TEST:-$src_test}
rewritten=no
[ -n "${OLD_TEST:-}" ] && rewritten=yes
dest=${OLD_TEST_DEST:-$test_file}

for side in $sides; do
  if [ "$side" = before ]; then commit=$before; else commit=$after; fi
  log="$art/$key.$side.log"
  {
    echo "# key=$key side=$side commit=$(git -C "$root" rev-parse --short "$commit") lang=$lang test=$test_file rewritten=$rewritten"
    echo "# $(date '+%Y-%m-%d %H:%M:%S')"
  } > "$log"
  git -C "$wt" checkout -q -f --detach "$commit" && git -C "$wt" clean -q -fd -e node_modules >/dev/null
  # after の側も同じ試験ファイルを使う。OLD_TEST は before と after の両方の API に合う形で書く
  mkdir -p "$wt/$(dirname "$dest")"
  cp "$old_test" "$wt/$dest"
  code=0
  if [ "$lang" = ts ]; then
    (
      cd "$wt" || exit 2
      bun install >/dev/null 2>&1
      bun add -d fast-check@4.11.0 >/dev/null 2>&1 || exit 3
      bun test "./$dest"
    ) >> "$log" 2>&1
    code=$?
  else
    [ -n "$mod_file" ] || { echo "rs には親モジュールのファイルが要る" >&2; exit 2; }
    omod=${OLD_MOD:-$mod_file}
    name=$(basename "$dest" .rs)
    pdir=$(dirname "$dest")
    printf 'mod %s;\n' "$name" > "$wt/$pdir/mod.rs"
    grep -q '^#\[cfg(test)\] mod prop_regress;' "$wt/$omod" || printf '\n#[cfg(test)] mod prop_regress;\n' >> "$wt/$omod"
    (
      cd "$wt/src-tauri" || exit 2
      grep -q '^proptest' Cargo.toml || cargo add --dev proptest@1.12.0 >/dev/null 2>&1 || exit 3
      CARGO_TARGET_DIR=${BEFORE_TARGET:-$HOME/Documents/family-computing.wt/.cargo-target-351-before} \
        cargo test --lib "$name" -- --nocapture
    ) >> "$log" 2>&1
    code=$?
  fi
  if grep -qE 'Counterexample|minimal failing input' "$log"; then
    verdict=failed-property
  elif [ $code -eq 0 ]; then
    if grep -qE '(^| )[1-9][0-9]* pass|test result: ok\. [1-9]' "$log"; then verdict=passed; else verdict=no-tests-ran; fi
  elif grep -qE 'error\[E|error: could not compile|Cannot find module|SyntaxError|Export named .* not found|is not a function|not exported' "$log"; then
    verdict=build-failed
  else
    verdict=failed-other
  fi
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$key" "$side" "$(git -C "$root" rev-parse --short "$commit")" "$verdict" "$code" "$rewritten" >> "$art/results.tsv"
  echo "$key $side $verdict (exit $code) -> $log"
done
