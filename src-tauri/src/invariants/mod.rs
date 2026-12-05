// 暗黙の不変条件の試験とモデル検査のハーネス（#352）。一覧と結果は docs/invariants.md にある。
// - proptest の試験は #[cfg(test)]、Kani のハーネスは #[cfg(kani)] で、それぞれの領域のファイルに置く
// - 試験の名前は inv_ で始める（scripts/invariants.sh が cargo test inv_ で選ぶ）
// - HOME や環境変数を触る試験は crate::NATIVE_TEST_LOCK を取る
mod pty_ops;
mod snapshot_files;
mod cross_impl;
