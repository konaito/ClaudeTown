#!/usr/bin/env bash
# 暗黙の不変条件の確かめを全部流す（#352）。一覧と結果は docs/invariants.md にある。
#   scripts/invariants.sh           性質試験（bun と cargo）、TLC のモデル検査、Kani のハーネスを順に流す
#   scripts/invariants.sh quick     性質試験だけ（TLC と Kani を飛ばす）
# TLC は tla2tools.jar（TLA2TOOLS_JAR、既定 ~/.local/share/tla/tla2tools.jar）と java が要る。
# Kani は cargo kani が要る。どちらも無ければ入れ方を出して止まる（試験の一部を黙って飛ばさない）。
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
mode="${1:-all}"
jar="${TLA2TOOLS_JAR:-$HOME/.local/share/tla/tla2tools.jar}"

step() { printf '\n==> %s\n' "$*"; }

step "bun test src/invariants"
(cd "$root" && bun test src/invariants)

step "cargo test inv_（src-tauri）"
(cd "$root/src-tauri" && cargo test --lib inv_ -- --test-threads=1)

if [ "$mode" = "quick" ]; then
  echo
  echo "quick: TLC と Kani は飛ばした"
  exit 0
fi

step "TLC（invariants/tla）"
if ! command -v java >/dev/null 2>&1 || [ ! -f "$jar" ]; then
  echo "TLC が見つからない。java を入れ、tla2tools.jar（v1.8.0）を $jar に置く:" >&2
  echo "  mkdir -p ~/.local/share/tla && curl -sSL -o ~/.local/share/tla/tla2tools.jar https://github.com/tlaplus/tlaplus/releases/download/v1.8.0/tla2tools.jar" >&2
  exit 2
fi
shopt -s nullglob
for cfg in "$root"/invariants/tla/*.cfg; do
  spec="${cfg%.cfg}.tla"
  name="$(basename "$spec" .tla)"
  # 反例を見せるためのモデル（名前が _Counterexample で終わる）は、不変条件が破れるのが期待どおり
  expect_violation=0
  case "$name" in *_Counterexample) expect_violation=1 ;; esac
  meta="$(mktemp -d)"
  set +e
  out="$(cd "$root/invariants/tla" && java -XX:+UseParallelGC -cp "$jar" tlc2.TLC -workers auto -deadlock -metadir "$meta" -config "$cfg" "$spec" 2>&1)"
  code=$?
  set -e
  rm -rf "$meta"
  if [ "$expect_violation" = 1 ]; then
    if [ $code -ne 0 ] && grep -q "is violated" <<<"$out"; then
      echo "ok   $name（期待どおり不変条件が破れた）"
    else
      echo "$out" | tail -20
      echo "NG   $name（反例が出るはずのモデルで反例が出なかった）" >&2
      exit 1
    fi
  else
    if [ $code -eq 0 ]; then
      echo "ok   $name（$(grep -Eo '[0-9,]+ distinct states found' <<<"$out" | head -1)）"
    else
      echo "$out" | tail -30
      echo "NG   $name" >&2
      exit 1
    fi
  fi
done

step "Kani（src-tauri の #[cfg(kani)] のハーネス）"
if ! cargo kani --version >/dev/null 2>&1; then
  echo "cargo kani が見つからない。入れ方: cargo install --locked kani-verifier && cargo kani setup" >&2
  exit 2
fi
(cd "$root/src-tauri" && cargo kani --lib)

echo
echo "全部通った"
