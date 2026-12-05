#!/bin/bash
# verify-claudetown の台本。開発版の Claude Town（Claude Town Dev）を合成の町で起動し、bench モードで操作を起こして証拠を残す。
#
#   .claude/skills/verify-claudetown/run.sh doctor
#   .claude/skills/verify-claudetown/run.sh latency [ラベル] [周の数]   操作の反応（scripts/bench.ts --scenes latency）
#   .claude/skills/verify-claudetown/run.sh cleanup                      自分が起動したものの残りを pid で止める
#
# 証拠の置き場所は ARTIFACTS（既定は本体の checkout の artifacts/verify-claudetown）。worktree の外に置き、cleanup では消さない。
# 安定版（/Applications/Claude Town.app）には触らない。名前でプロセスを止めない。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
MAIN="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir | sed 's#/.git$##')"
ARTIFACTS="${ARTIFACTS:-$MAIN/artifacts/verify-claudetown}"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$(dirname "$ROOT")/.cargo-target}"
CT_LOCK="${FC_CT_LOCK:-$HOME/.local/bin/ct-lock}"
PIDFILE="$ARTIFACTS/.running.pid"

doctor() {
  local bad=0
  echo "repo: ${ROOT}（$(git -C "$ROOT" rev-parse --short HEAD)、$(git -C "$ROOT" branch --show-current)）"
  echo "証拠: $ARTIFACTS"
  [ -x "$CT_LOCK" ] && echo "ct-lock: $("$CT_LOCK" status | tr '\n' ' ')" || { echo "NG ct-lock が無い（${CT_LOCK}）"; bad=1; }
  command -v bun >/dev/null && echo "bun: $(bun --version)" || { echo "NG bun が無い"; bad=1; }
  [ -d "$ROOT/node_modules" ] && echo "node_modules: ある" || { echo "NG node_modules が無い。bun install する"; bad=1; }
  grep -q '"identifier": "jp.fybe.family-computing.dev"' "$ROOT/src-tauri/tauri.conf.json" && echo "tauri.conf.json: 開発版の identifier" || { echo "NG tauri.conf.json が開発版の identifier でない。戻してから使う"; bad=1; }
  local bin="$CARGO_TARGET_DIR/debug/family-computing"
  if [ -x "$bin" ]; then echo "Rust: ${bin}（$(stat -f '%Sm' "$bin")）"; else echo "注意: $bin が無い。最初の起動で組む（数分〜十数分）。先に (cd src-tauri && cargo build --no-default-features) を流すとロックを長く持たない"; fi
  local p; p="$(lsof -nP -t -iTCP:1420 -sTCP:LISTEN || true)"
  if [ -n "$p" ]; then echo "1420: 使用中（pid ${p}）。ほかの子の開発版。止めずに、ct-lock の列で待つ"; else echo "1420: 空き"; fi
  local free; free=$(df -g / | awk 'NR==2{print $4}')
  echo "ディスクの空き: ${free}GB"; [ "$free" -ge 30 ] || { echo "NG 30GB 未満（bench.ts が断る）"; bad=1; }
  echo "load average: $(uptime | sed 's/.*load averages*: //')"
  return $bad
}

latency() {
  local label="${1:-verify}" rounds="${2:-3}"
  local out="$ARTIFACTS/$label-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$out"
  doctor | tee "$out/doctor.txt"
  echo "$(git -C "$ROOT" rev-parse HEAD)" > "$out/commit.txt"
  # bench.ts がロックを取り、開発版を起動し、測り終えたら自分の木だけを pid で止める
  (cd "$ROOT" && bun run scripts/bench.ts --scenes latency --runs 1 --max-tries 2 --rounds "$rounds" --label "$label" --out "$out") 2>&1 | tee "$out/bench.log" &
  echo $! > "$PIDFILE"
  wait $! || true
  rm -f "$PIDFILE"
  # 1回ごとの作業の場所（画面の記録 perf.jsonl、開発版の dev.log、代役が受け取った文）を証拠へ写す
  local work; work="$(sed -n 's/.*作業の場所は \(.*\)$/\1/p' "$out/bench.log" | head -1)"
  if [ -n "$work" ] && [ -d "$work" ]; then
    for d in "$work"/latency-*; do
      [ -d "$d" ] || continue
      mkdir -p "$out/$(basename "$d")"
      cp "$d"/perf.jsonl "$d"/dev.log "$d"/chat-received.jsonl "$out/$(basename "$d")/" 2>/dev/null || true
    done
  fi
  echo "証拠: $out"
  ls "$out"
  # 判定は表ではなく記録で見る。有効な回が1つも無ければ失敗
  bun -e '
    const fs = require("fs"); const dir = process.argv[1];
    const f = fs.readdirSync(dir).find((x) => x.endsWith(".jsonl"));
    if (!f) { console.log("NG 記録の jsonl が無い"); process.exit(1); }
    const runs = fs.readFileSync(dir + "/" + f, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const ok = runs.filter((r) => r.valid);
    for (const r of runs) console.log(`${r.valid ? "有効" : "無効"} ${r.reason ?? ""} 記録 ${r.latency?.samples?.length ?? 0} 件、送った文 ${r.latency?.received ?? 0}/${r.latency?.sent ?? 0} 通が代役に届いた`);
    process.exit(ok.length ? 0 : 1);
  ' "$out"
}

cleanup() {
  # bench.ts は止められると自分の木と町の sleep とロックを片付ける（SIGTERM）。名前では止めない
  if [ -f "$PIDFILE" ]; then
    local p; p="$(cat "$PIDFILE")"
    for c in $(pgrep -P "$p" || true) "$p"; do kill -TERM "$c" 2>/dev/null || true; done
    rm -f "$PIDFILE"
  fi
  "$CT_LOCK" status || true
  echo "証拠は残した: $ARTIFACTS"
}

case "${1:-}" in
  doctor) doctor ;;
  latency) shift; latency "$@" ;;
  cleanup) cleanup ;;
  *) echo "使い方: $0 doctor | latency [ラベル] [周の数] | cleanup"; exit 2 ;;
esac
