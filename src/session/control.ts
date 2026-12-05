// チャット欄からモデル、権限モード、effort を替えるときの決まり（#97、effort は #291）。画面は SessionControls.tsx。
// 選択はいつでも押せる。今は替えられなければ予約し、替えられるようになったら替える（always-switch）。
// - app（このアプリが PTY で立てた claude）: 端末に /model と Shift+Tab を書く（src-tauri/src/switch.rs）。予約も Rust が持つ。
//   モデルは作業中でもすぐ効く。承認待ちだけ待つ。モードは待機中に替える（作業中と承認待ちは予約）
// - none（端末で起動したセッション、記録から読むだけのセッション、チームメイト、sub-agent）: 外から届ける口が無い。代わりの手を出す
// - effort は app だけが替えられる（/effort のピッカーで s、作業中でも効く。承認待ちだけ待つ）

import type { Agent } from "../model";

/** 候補は仕様書にある別名だけにする。今の値が別名でなければ（node は claude-sonnet-5-5 のような id で返る）、その値も選択肢に出す */
export const MODELS: { value: string; label: string }[] = [
  { value: "opus", label: "Opus" },
  { value: "sonnet", label: "Sonnet" },
  { value: "haiku", label: "Haiku" },
];

/** 権限モード。並びは CLI の Shift+Tab の順に寄せ、残りを後ろに置いた */
export const MODES: { value: string; label: string; title: string }[] = [
  { value: "default", label: "default", title: "道具を使う前に承認を求める" },
  { value: "acceptEdits", label: "acceptEdits", title: "ファイルの編集は承認なしで進める" },
  { value: "plan", label: "plan", title: "計画だけを立てる。進める前に計画の確認（承認の欄）が出る" },
  { value: "auto", label: "auto", title: "承認の要否を Claude Code が判断する" },
  { value: "dontAsk", label: "dontAsk", title: "許可の決まりに無い道具は、聞かずに断る" },
  { value: "bypassPermissions", label: "bypassPermissions", title: "承認を全部飛ばす" },
];

/** claude の --effort と /effort のピッカーの段（低い順）。Rust の pty::EFFORTS と同じ */
export const EFFORTS: { value: string; label: string; title: string }[] = [
  { value: "low", label: "low", title: "速く、考える量を減らす" },
  { value: "medium", label: "medium", title: "速さと考える量の釣り合いを取る" },
  { value: "high", label: "high", title: "よく考える" },
  { value: "xhigh", label: "xhigh", title: "high より深く考える（対応するモデルだけ）" },
  { value: "max", label: "max", title: "いちばん深く考える。時間とトークンを多く使う" },
];

/** どの口で替えるか。app はこのアプリが PTY で立てた claude（端末に /model と Shift+Tab を書く、src-tauri/src/switch.rs）。
 *  none は外から届ける口が無いセッション */
export type Route = "app" | "none";

export function routeOf(a: Pick<Agent, "kind" | "source" | "capabilities">): Route {
  if (a.source === "app" && a.capabilities?.terminal) return "app";
  return "none";
}

export type What = "model" | "mode" | "effort";

/** 画面に出す名前 */
export const LABEL: Record<What, string> = { model: "モデル", mode: "権限モード", effort: "effort" };

/**
 * 選んだ値をいつ当てるか。now はすぐ、wait は予約して when の時点で当てる、none は当てる口が無い（why に代わりの手を書く）。
 * 選択はどの場合も押せる。none のときは、選んだら why を出す
 */
export type Plan = { kind: "now" } | { kind: "wait"; when: string } | { kind: "none"; why: string };

/** Shift+Tab の順に出ないので、端末に書いても届かないモード（2026-11-21、v2.1.330 で確かめた） */
export const UNREACHABLE_MODES = ["dontAsk"];

/**
 * 承認の欄（ExitPlanMode の計画の確認を含む）が出ている間は待つ。端末に書くので、承認の画面に入力が入る（Enter は許可になる）
 */
export function planOf(a: Pick<Agent, "kind" | "state" | "source" | "capabilities" | "name">, what: What, value: string | null): Plan {
  if (routeOf(a) === "none") return { kind: "none", why: noRouteWhy(a, what, value) };
  if (what === "mode" && value && UNREACHABLE_MODES.includes(value)) {
    return { kind: "none", why: `${value} は Shift+Tab の順に出ないので、端末からは替えられない。claude を --permission-mode ${value} で起動し直す` };
  }
  if (a.state === "waiting_permission") return { kind: "wait", when: "承認に答えたら替える" };
  // モードは Shift+Tab で順に回すので、途中のモード（bypassPermissions など）を通る。道具が走っている間には回さない
  if (what === "mode" && a.state !== "idle") return { kind: "wait", when: "このターンが終わったら替える" };
  return { kind: "now" };
}

/** 外から届ける口が無いセッションで、代わりにできること。Claude Code に外から入力やモデルを渡す口は無い（README の「モデルと権限モードと effort」） */
export function noRouteWhy(a: Pick<Agent, "kind" | "source">, what: What, value: string | null): string {
  const v = value ?? (what === "model" ? "<モデル>" : what === "effort" ? "<effort>" : "<モード>");
  // /effort に値を付けて打つと、会話があると新しいセッションの既定まで替わる（2026-11-23、v2.1.330 で確かめた）。ピッカーの s はこのセッションだけ
  const inTerm = what === "model" ? `/model ${v} を打つ` : what === "effort" ? `/effort を開き、${v} に動かして s を押す（値を付けて打つと既定まで替わる）` : v === "plan" ? "/plan を打つか、Shift+Tab で plan にする" : `Shift+Tab で ${v} にする`;
  if (a.kind === "subagent") return "sub-agent は親のセッションの中で動くので、ここからは替えられない";
  if (a.kind === "teammate") {
    if (what === "effort") return "チームメイトの effort は、ここからは替えられない";
    return what === "model"
      ? "チームメイトのモデルは起動のときに決まり、後から替えられない（Claude Code の仕様）"
      : `チームメイトの権限モードは、リードの端末でそのチームメイトを開き、Shift+Tab で ${v} にする（次のターンから効く）`;
  }
  return `Claude Town の外で起動したセッションには、外から入力を届ける口が無い。起動したターミナルで ${inTerm}`;
}

/** モデルの選択肢。今の値が候補の別名でなければ先頭に足す */
export function modelOptions(current: string | null | undefined): { value: string; label: string }[] {
  if (!current || MODELS.some((m) => m.value === current)) return MODELS;
  // 幅が狭いので、表示だけ claude- を外す（値はそのまま）
  return [{ value: current, label: current.replace(/^claude-/, "") }, ...MODELS];
}

/** effort の選択肢。今の値が候補に無ければ先頭に足す */
export function effortOptions(current: string | null | undefined): { value: string; label: string; title: string }[] {
  if (!current || EFFORTS.some((m) => m.value === current)) return EFFORTS;
  return [{ value: current, label: current, title: current }, ...EFFORTS];
}

/** 権限モードの選択肢。今の値が候補に無ければ（新しいモードなど）先頭に足す */
export function modeOptions(current: string | null | undefined): { value: string; label: string; title: string }[] {
  if (!current || MODES.some((m) => m.value === current)) return MODES;
  return [{ value: current, label: current, title: current }, ...MODES];
}
