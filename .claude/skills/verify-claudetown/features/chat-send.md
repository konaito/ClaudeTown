# チャットの送信

入力欄に文を打って Enter で送る。アプリが立てた端末のセッションでは、Rust が端末の入力欄へ貼って Enter を押す（`composer.rs` の `send_or_queue`）。

## Sub-features

- `send` Enter から、会話の欄にその文の吹き出しが出るまで（仮の吹き出し `.msg.me.pending` でもよい）。
- `send-real` Enter から、その文が Claude Code の記録（jsonl）から読んだ吹き出し（`.pending` でない）になるまで。
- `send-clear` Enter から、入力欄が空になるまで。
- 起動前に送った文は Rust が預かり、起動したら送る（ここでは測らない。`?bench=boot` のモード）。

## How to get to it (user POV)

- 子を選び、チャットの入力欄に文を打って Enter を押す。

## Driving it with bench（latency）

前提: いつもの前提。代役の世帯が起動済み（`boot_status` の booted が true）。

- **打って送る。** 入力欄に `計測 <周>-<番号>-<乱数>` を入れて `input`、200ms 待ってから `keydown` の Enter。
- **終わり。** `send` は文を含む `.panel .talk .msg.me` が出る。`send-real` はそのうち `.pending` でないものが出る。`send-clear` は入力欄の値が空。
- **届いた証拠。** 代役が受け取った文を `chat-received.jsonl` に書く。bench.ts が送った文と突き合わせ、届かなかった文があればその回を無効にする。表の上の「送った文が代役に届いた数」。

## Gotchas

- Rust は貼り付けと Enter の間を150ms 空け、前後で画面と状態を読み直す（承認の画面に Enter を送らないため）。送信の応答はそれより早く返らない。
- 代役は返事を書かない。返事の吹き出しは測っていない。
- 会話の取り直しは、送った直後に1回、その後は待機中なら2.5秒から10秒の間隔（`useConversation.ts`）。send-real はこの間隔に左右される。
