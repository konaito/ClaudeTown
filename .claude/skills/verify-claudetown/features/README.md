# Claude Town の確かめの地図

ここは Claude Town の、本人が触る機能の確かめ方の正本。開発版を動かす前に読み、当たる機能のファイルを手順に使う。

## いつもの前提

- `../run.sh doctor` が NG なしで終わる。
- 開発版は `scripts/bench.ts` が合成の町で起動する（`../SKILL.md` の Launch）。町は30世帯・100人（作業中20、承認待ち5）と、1000件の会話の子（`e0000000-0000-4000-8000-000000000002`）。
- 代役の claude（`scripts/bench-chat-claude.ts`）の世帯を、画面が `/tmp/bench-town/chat` に立てる。
- 人の画面を押さない。操作は画面の bench モードが DOM の出来事で起こす。

## 動かし方の決まり

- 押す所は data 属性とクラス（`data-aid`、`.card`、`.mini`、`.panel .tabs button`）で決める。座標と並び順に頼らない。
- 判定は見出しの名前、クラス（`.open`、`.on`、`.pending`）、会話の欄の中身、代役が受け取った文で見る。
- 新しい操作を足すときは `src/term/latency.ts` に足し、`scripts/bench.ts` の表の並び（`summarize` の op の配列）にも足す。

## 機能

| ファイル | 機能 | 測る操作 |
| --- | --- | --- |
| [select-card.md](select-card.md) | 町でキャラ（カード）を選ぶ | select |
| [panel-switch.md](panel-switch.md) | 右パネルの切り替え（ほかの子へ、タブ） | open-chat、tab-state、tab-chat |
| [slash-complete.md](slash-complete.md) | 入力欄の / の補完 | slash |
| [chat-send.md](chat-send.md) | チャットの送信 | send、send-real、send-clear |
