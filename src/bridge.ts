// Tauri の命令を呼ぶ口。
// 開発中にブラウザで開いたとき（見た目の確認）は、public/dev-*.json を読み、送信はしない。
import { Channel, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { countCall, perfCounters } from "./term/perf";
import { deltaOf } from "./conv";
import type { ConvItem } from "./model";

const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Tauri のアプリの中か（開発版と安定版）。開発中にブラウザで開いたときは false */
export const IN_TAURI = inTauri;
const LOADED_AT = Date.now();

async function devJson<T>(name: string, fallback: T): Promise<T> {
  const r = await fetch(`/${name}`, { cache: "no-store" });
  if (!r.ok) return fallback;
  return (await r.json()) as T;
}

export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (inTauri) { countCall(cmd); return invoke<T>(cmd, args); }
  if (cmd === "snapshot") {
    const r = await fetch("/dev-snapshot.json", { cache: "no-store" });
    if (!r.ok) throw new Error("dev-snapshot.json が無い。`src-tauri/target/debug/family-computing --snapshot > public/dev-snapshot.json` で作る");
    return (await r.json()) as T;
  }
  // 見た目の確認用: public/dev-house-places.json（Rust の house_places の出力）。無ければ空の一覧
  if (cmd === "house_places") return devJson<T>("dev-house-places.json", { sessions: [], places: null } as T);
  if (cmd === "place_repos") return devJson<T>("dev-place-repos.json", {} as T);
  // 見た目の確認用: public/dev-update-status.json（Rust の update_status の出力）。無ければ更新の欄も点も出さない
  if (cmd === "update_status") return devJson<T>("dev-update-status.json", null as T);
  // 見た目の確認用: ?approval=<名前> を付けると、承認の欄の中身に public/dev-approval-<名前>.json（Rust の session_detail の出力の形）を返す
  if (cmd === "session_detail" && location.search.includes("approval=")) {
    return devJson<T>(`dev-approval-${new URLSearchParams(location.search).get("approval")}.json`, { pending: [] } as T);
  }
  // 見た目の確認用: public/dev-session-detail.json（承認待ちの中身。どのセッションにも同じものを返す）。無ければ承認待ちなし
  if (cmd === "session_detail") return devJson<T>("dev-session-detail.json", null as T);
  // 見た目の確認用: ?boot を付けると、起動を待って1件預かっている様子を返す（信頼の確認の画面を疑う長さ）
  if (cmd === "boot_status" && location.search.includes("boot")) return { booted: false, rowSeen: false, startedAt: LOADED_AT - 10_000, queued: [{ text: "起動前に送った文", at: LOADED_AT }], done: [] } as T;
  // ブラウザ表示では本物の会話を読めない。別のセッションの会話を見せて取り違えに見えないよう、仮の1件だけ返す
  // 見た目の確認用: ?longconv を付けると、スクロールが要る長さの仮の会話を返す
  // 見た目の確認用: ?conv を付けると public/dev-conversation.json（`--conversation <id>` の出力の Ok）を返す
  // 中身が { items, live } のときは live（今の動きと順番待ち）も返す
  if (cmd === "conversation" && location.search.includes("conv") && !location.search.includes("longconv")) {
    const j = await devJson<ConvItem[] | { items: ConvItem[]; live?: unknown }>("dev-conversation.json", []);
    if (Array.isArray(j)) return deltaOf(j, args?.since as number | null) as T;
    return { ...deltaOf(j.items, args?.since as number | null), live: j.live ?? null } as T;
  }
  if (cmd === "conversation" && location.search.includes("longconv")) return deltaOf(fakeConv(), args?.since as number | null) as T;
  if (cmd === "conversation") return deltaOf([{ role: "assistant", text: `（ブラウザ表示の仮の会話）${String(args?.sessionId ?? "").slice(0, 8)} の会話は、アプリの中で Claude Code の記録から読む。` }], args?.since as number | null) as T;
  console.info("[ブラウザ表示なので実行しない]", cmd, args);
  return "ブラウザ表示" as T;
}

/**
 * 見た目の確認用の仮の会話。?longconv=<件数> で件数を変える（#10 の計測は 80 件、Rust が画面へ渡す上限と同じ）
 * &grow を付けると5秒ごとに1件増える（増えた吹き出しだけ描くかを確かめる）
 */
function fakeConv(): ConvItem[] {
  const q = new URLSearchParams(location.search);
  const n = (Number(q.get("longconv")) || 24) + (q.has("grow") ? Math.floor((Date.now() - LOADED_AT) / 5000) : 0);
  // 5件ごとに、発言、返事、道具の行、送ったお手紙、受け取ったお手紙を並べる（吹き出しの種類を全部出す）
  return Array.from({ length: n }, (_, i): ConvItem => {
    const at = Date.UTC(2026, 10, 13, 0, i);
    const head = `（仮の会話 ${i + 1}）`;
    switch (i % 5) {
      case 0: return { role: "user", at, text: `${head}スクロールの端のグラデーションを確かめるための文。` };
      case 1: return { role: "assistant", at, text: `${head}**太字**と \`コード\` を含む返事。\n\n## 見出し\n- 箇条 1\n- 箇条 2` };
      case 2: return { role: "tool", at, text: `読む: ${head}src/App.tsx` };
      case 3: return { role: "tool", at, text: `話す: ${head}`, sent: { to: "uds:/tmp/cc-socks/1.sock", summary: `${head}送ったお手紙`, text: `${head}送ったお手紙の**本文**` } };
      default: return { role: "user", at, text: `${head}受け取ったお手紙の**本文**`, letter: { fromName: "別の子", fromRaw: "mock/bbbbbbbb/child" } };
    }
  });
}

/**
 * 端末のイベント。ev は size / replay / data / exit / error / input_error。
 * replay と data は { s }（出力を UTF-8 の文字列に戻したもの）。Tauri では Rust が PTY の出力を文字列にし、16ms ごとにまとめて送る（#9）
 */
/** 端末のイベントの中身。ev ごとに入るものが違い、無いこともあるので全部省略可能にしてある */
export type TermData = { cols?: number; rows?: number; s?: string; reason?: string; code?: number; message?: string };
export type TermEvent = { id: string; ev: string; data: TermData };

/** 1つのセッションの端末を開き、イベントを受ける。戻り値で閉じる */
export async function openTerminal(sessionId: string, on: (e: TermEvent) => void): Promise<() => void> {
  if (inTauri) {
    // このターミナルだけに送る口（Channel）
    let open = true;
    const ch = new Channel<{ ev: string; data: TermData }>((m) => {
      perfCounters.ipc++;
      perfCounters.bytes += m.data?.s?.length ?? 0;
      if (open) on({ id: sessionId, ev: m.ev, data: m.data });
    });
    countCall("term_open");
    const generation = await invoke<number>("term_open", { sessionId, onEvent: ch });
    return () => { open = false; countCall("term_close"); invoke("term_close", { sessionId, generation }).catch(() => {}); };
  }
  on({ id: sessionId, ev: "error", data: { message: "ブラウザ表示ではターミナルを開けない" } });
  return () => {};
}

export async function setFullscreen() {
  if (inTauri) {
    const w = getCurrentWindow();
    await w.setFullscreen(!(await w.isFullscreen()));
  } else if (document.fullscreenElement) {
    await document.exitFullscreen();
  } else {
    await document.documentElement.requestFullscreen();
  }
}

/** 文字列をクリップボードに入れる。アプリでは Tauri の clipboard-manager（Rust 側で書く）を使う。
 * WebKit の navigator.clipboard は人の操作の中からしか書けず、開発版で計測のコードから呼ぶと NotAllowedError になった（PR #73） */
export async function copyText(text: string) {
  if (inTauri) await writeText(text);
  else await navigator.clipboard.writeText(text);
}

export type FileDrop = { type: "enter" | "over" | "leave" | "drop"; paths?: string[] };

/** 窓にファイルを落としたとき（#64）。Tauri はドロップを窓で受け、手元のパスを渡す（webview の drop イベントにはパスが無い）。
 * ブラウザ表示では何もしない。返した関数で聞くのをやめる */
export function onFileDrop(handler: (e: FileDrop) => void): () => void {
  if (!inTauri) return () => {};
  let off: (() => void) | null = null;
  let done = false;
  getCurrentWindow().onDragDropEvent((e) => handler(e.payload as FileDrop)).then((u) => { if (done) u(); else off = u; }).catch(() => {});
  return () => { done = true; off?.(); };
}
