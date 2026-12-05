# 町でキャラを選ぶ

町（Family のビュー）のカードを押すと、その子が選ばれ、右パネルにその子のチャットが開く。

## Sub-features

- `select` カードを押してから、右パネルの見出しがその子の名前になり、カードに選んだ印（`.fnode.open`）が付くまで。
- 孫より下の小さい札（`.mini`）は、押すと大きいカード（`.pop`）が重なる。

## How to get to it (user POV)

- 町のカードをクリックする。右クリックはターミナルを開く（ここでは測らない）。

## Driving it with bench（latency）

前提: いつもの前提。町の先頭から6人（長い会話の子と代役の子を除く）を順に選ぶ。

- **押す。** `.fnode-body[data-aid="<id>"]` の中の `.card`（無ければ `.mini`）に `click()`。
- **終わり。** `.panel .p-head .pn` の文字がカードの名前（`.cname` か `.mini-name`）と同じで、`.fnode.open .fnode-body[data-aid="<id>"]` がある。その後の描画まで。
- **証拠。** `latency-1/perf.jsonl` の `{"op":"select",...}` の行。1周に3回。

## Gotchas

- 町が大きいと、選ぶたびに全部の世帯の FamilyCanvas が描き直される（selected が全部に渡るため）。
- 代役の子と長い会話の子は町に出るまで数秒かかる。latency.ts は出るまで60秒待つ。
