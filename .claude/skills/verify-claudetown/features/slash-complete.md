# 入力欄の / の補完

入力欄の頭で / を打つと、組み込みのコマンドとスキルの候補が出る。

## Sub-features

- `slash` / を入れてから、補完の一覧（`.panel .cmp-menu`）に候補が出るまで。
- 開くたびに Rust の `slash_commands` で一覧を読み直す（#315）。届くまでは前の一覧（初めては組み込みのコマンドだけ）を出す。

## How to get to it (user POV)

- チャットの入力欄で / を打つ。Tab か Enter で決める。Esc で閉じる。

## Driving it with bench（latency）

前提: いつもの前提。代役の世帯を選び、入力欄が使える（disabled でない）。

- **打つ。** 入力欄に focus し、value の setter で `/` を入れて `input` を起こす。
- **終わり。** `.panel .cmp-menu > *` が1つ以上。記録の `items` は出た候補の数。
- **戻す。** value を空にして `input`、一覧が消えるのを待つ（測らない）。
- **証拠。** `perf.jsonl` の `slash` の行。

## Gotchas

- 合成の `~/.claude` にはスキルが無いので、候補は組み込みのコマンドだけ。本人の Mac ではスキルが数百あり、一覧が長い。
