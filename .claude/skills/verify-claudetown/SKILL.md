---
name: verify-claudetown
description: Claude Town（Tauri 2 の macOS アプリ、このリポジトリ）の開発版を合成の町で起動し、画面の bench モードで本物の操作（町のカードを押す、パネルとタブの切り替え、/ の補完、チャットの送信）を起こして、画面に出るまでの時間と結果を証拠に残す。UI・送信・切り替えの変更を確かめるとき、操作の反応を直す前と後で比べるとき、開発版の動きを人の画面を使わずに確かめるときに使う。
---

# verify-claudetown

Claude Town の開発版（`bun tauri dev` で起動する Claude Town Dev）を、人の画面を押さずに動かして確かめる台本。
操作は画面の中の bench モード（`src/term/bench.ts`）が DOM の出来事で起こす。外から回すのは `scripts/bench.ts`。
窓を cliclick などで押さない。押すと安定版や本人の別のアプリに当たる。

## 守ること

- 安定版（`/Applications/Claude Town.app`）を止めない、差し替えない、CLI で呼ばない。開発版と安定版の実行ファイル名は同じ（`family-computing`）なので、`pkill` や `killall` で名前を指定して止めない。止めるのは自分が起動した pid だけ。
- 1420 番（vite）と開発版の窓は、ほかの子と分け合う。`~/.local/bin/ct-lock` の列に並んで使う（`scripts/bench.ts` が1回ごとに取って放す）。1420 を使っているプロセスは止めない。
- HOME は分けない。開発版が読む先と書く先は、`scripts/bench.ts` が `FC_CLAUDE_HOME`、`FC_STATE_DIR`、`FC_LETTERS`、`FC_PERM_DIR`、`FC_APP_HOME` で1回ごとの一時の場所に向ける。本物の `~/.claude` と `~/.family-computing/` は読まず、書かない。claude は代役（`scripts/bench-chat-claude.ts`）で、利用枠を使わない。
- `src-tauri/tauri.conf.json` は開発版の設定（identifier `jp.fybe.family-computing.dev`）のまま使う。

## Launch

```bash
cd <worktree>
bun install                                   # node_modules が無ければ
(cd src-tauri && CARGO_TARGET_DIR=$(dirname $PWD)/../.cargo-target cargo build --no-default-features)   # 先に組む。bench の起動は --no-default-features で組むので同じ形で
.claude/skills/verify-claudetown/run.sh latency <ラベル> <周の数>
```

- `run.sh latency` は `scripts/bench.ts --scenes latency --runs 1 --max-tries 2 --rounds <周の数>` を流す。bench.ts は、ct-lock を取り、合成の町（30世帯・100人、作業中20、承認待ち5、1000件の会話の子）を作り、`bun tauri dev` で開発版を起動する。画面が代役の claude の世帯を `/tmp/bench-town/chat` に立て、起動の印を見てから3秒待つ（`composer.rs` の `gate_of`）。
- 用意ができた印は、画面の記録（`perf.jsonl`）の `{"bench":"latency","prep":true,...}` の行。`vis` が `visible` でないと描画の時刻が取れず、全部の操作が ok: false になる。
- 窓は最前面に出る（`FC_BENCH_TOP`）。本人が全画面のアプリを前面にしている間は窓が隠れ、その回は無効になる。
- Rust を組み直すと起動に数分〜十数分かかる。ほかの worktree と `CARGO_TARGET_DIR` を共有しているので、組み立てのロック待ちが出る。その間も ct-lock を持つので、先に組んでおく。
- 1回の起動は bench.ts が10分で打ち切る。周の数は10分に収まるようにする（1周およそ10秒。起動に1〜4分）。

## Doctor

```bash
.claude/skills/verify-claudetown/run.sh doctor
```

読むだけ。repo とコミット、ct-lock の持ち主と列、bun、node_modules、tauri.conf.json が開発版か、組んだ Rust の時刻、1420 番の持ち主、ディスクの空き（30GB 未満は bench.ts が断る）、load average を出す。NG が1つでもあれば終了コード 1。
load average がコア数（10）より大きいときは、数字がぶれる。前と後を比べるときは交互に測る。

## Drive

操作の一覧と、それぞれの起こし方と終わりの条件は `features/README.md` と各ファイルにある。画面の側の手順は `src/term/latency.ts`。

- 町のカード: `.fnode-body[data-aid="<id>"]` の中の `.card`（子）か `.mini`（孫より下）を `click()`。
- 右パネル: 見出しの名前は `.panel .p-head .pn`、タブは `.panel .tabs button`（文字が「チャット」「状態」「ターミナル」）、会話の欄は `.panel .talk .msg`（自分の文は `.msg.me`、仮の吹き出しは `.msg.me.pending`）。
- 入力欄: `.panel .composer textarea`。値は `HTMLTextAreaElement.prototype` の value の setter で入れてから `input` の出来事を起こす（React の onChange が拾う）。送るのは `keydown` の Enter。
- 補完の一覧: `.panel .cmp-menu` の子。

ほかの bench モード（`?bench=new|open|order|drop|boot|views|scene` など）は `src/term/bench.ts` の頭に一覧がある。軽さの計測は `docs/perf/README.md`。

## Evidence

- 置き場所は `ARTIFACTS`（既定は本体の checkout の `artifacts/verify-claudetown/`、gitignore 済み）。1回ごとに `<ラベル>-<日時>/` を作り、次を置く。
  - `doctor.txt`、`commit.txt`（測ったコミット）、`bench.log`（bench.ts の出力）
  - `<日付>-<ラベル>.jsonl`（1回の起動ごとの記録。`latency.samples` に操作ごとの時間）と、同じ名前の `.md`（操作ごとの中央値、p90、最小、最大）
  - `latency-1/perf.jsonl`（画面が書いた1回ずつの行）、`latency-1/dev.log`（開発版の出力）、`latency-1/chat-received.jsonl`（代役が受け取った文）
- 判定は表の数字ではなく記録で見る。`run.sh` は最後に、有効な回があるか、送った文が全部代役に届いたかを出し、有効な回が無ければ終了コード 1 で終わる。
- 証明の基準: 操作は DOM の出来事で起こす（App の setter を呼ばない）。送信は、画面の吹き出しに加えて、代役が受け取った文（`chat-received.jsonl`）と会話の jsonl に載った吹き出し（send-real）で、届いたことを確かめる。
- 時間は出来事を起こしてから、条件が真になった後の最初の requestAnimationFrame の次のタスクまで。合成の出来事なので、OS の入力の処理と WebKit の合成の時間は含まない。開発版（デバッグの Rust と vite 開発用の React）の数字なので、安定版の数字とは比べない。

## Cleanup

```bash
.claude/skills/verify-claudetown/run.sh cleanup
```

bench.ts は、終わったときと SIGINT・SIGTERM・SIGHUP を受けたときに、自分が起動した開発版の木、町の sleep、ct-lock を片付ける。`run.sh cleanup` は、途中で止まった `run.sh` が残した bench.ts の pid（`ARTIFACTS/.running.pid`）にだけ SIGTERM を送る。名前では止めない。証拠の置き場所は消さない。
片付いたかは `~/.local/bin/ct-lock status`（持ち主なし）と `lsof -nP -iTCP:1420 -sTCP:LISTEN`（自分の pid が無い）で見る。

## Helpers

- `run.sh doctor | latency [ラベル] [周の数] | cleanup`（このディレクトリ）
- `scripts/bench.ts --scenes latency`（場面の定義と表の作り方）、`scripts/bench-town.ts`（合成の町）、`scripts/bench-chat-claude.ts`（チャットの代役）、`src/term/latency.ts`（画面の側の手順）
