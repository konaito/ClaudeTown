// 会話の欄の差分（#10）。Rust の conversation は、画面が持っている数（since）を受け取り、増えた分だけを返す。
// 各項目には通し番号 n が付き、吹き出しの key に使う
import { BUILTINS } from "./composer/commands";
import { isSlashCommand } from "./composer/edit";
import type { ConvItem } from "./model";

/** 画面に持つ件数。Rust の KEEP_MESSAGES と同じ */
export const KEEP_CONV = 80;

/** 会話の取得が続けて何回失敗したら、画面に出すか。1回だけの失敗（ファイルの書き換え中、ブラウザ版の通信の揺れ）は次の取り直しで直るので出さない */
export const CONV_ERR_AFTER = 2;
export const convFailed = (failures: number): boolean => failures >= CONV_ERR_AFTER;

/** 今の動き（#59）。時刻は ISO の文字列か ms の数 */
export type LiveTool = { id: string; kind: string; text: string; at: string | number | null };
export type Live = {
  /** 結果がまだ無い道具（古い順） */
  tools: LiveTool[];
  /** 最後の出来事の種類と時刻 */
  last: "user" | "thinking" | "text" | "tool" | "result" | null;
  last_at: string | number | null;
  /** 最後に文が届いた時刻（ターンの始まり） */
  turn_at: string | number | null;
  /** 作業中に打たれて、まだ読まれていない文（順番待ち、古い順）。無ければ来ない */
  queued?: ConvItem[];
};

/** reset=true なら持っている分を捨てて items に置き換える。total は次の since に渡す。live は毎回全部が来る */
export type ConvDelta = { items: ConvItem[]; total: number; reset: boolean; live?: Live | null };

/** 末尾の1行に出す中身。label は今の動き、heads は複数の道具を実行中のときの中身の頭、since は経過を数え始める時刻 */
export type LiveSummary = { label: string; heads: string[]; since: number | null };

export function msOf(at: string | number | null | undefined): number | null {
  if (at == null || at === "") return null;
  const t = typeof at === "number" ? at : Date.parse(at);
  return Number.isFinite(t) ? t : null;
}

/**
 * 今の動きを1行に縮める。結果の無い道具が1つならその中身、複数なら種類ごとの件数（シェル2件・ccn 2件を実行中）と、新しい順に3件の頭。
 * 道具が無ければ「考え中」とし、最後の出来事から数える（thinking は書き終わってから jsonl に出るので、考えている間は前の出来事が最後になる）
 */
export function liveSummary(live: Live): LiveSummary {
  const t = live.tools;
  if (t.length === 1) return { label: t[0].text, heads: [], since: msOf(t[0].at) };
  if (t.length > 1) {
    const counts = new Map<string, number>();
    for (const x of t) counts.set(x.kind, (counts.get(x.kind) ?? 0) + 1);
    const label = [...counts].map(([k, n]) => `${k}${/^[\x00-\x7f]+$/.test(k) ? " " : ""}${n}件`).join("・") + "を実行中";
    return { label, heads: t.slice(-3).reverse().map((x) => x.text), since: msOf(t[0].at) };
  }
  // 作業中に変わった直後は、前のターンの末尾が最後の出来事のことがある。ターンの始まりより前からは数えない
  const last = msOf(live.last_at), turn = msOf(live.turn_at);
  return { label: "考え中", heads: [], since: last != null && turn != null ? Math.max(last, turn) : last };
}

/** 経過の書き方。59秒まで「12秒」、それより後は「1分5秒」、1時間より後は「1時間2分」 */
export function elapsedText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}秒`;
  if (s < 3600) return `${Math.floor(s / 60)}分${s % 60}秒`;
  return `${Math.floor(s / 3600)}時間${Math.floor((s % 3600) / 60)}分`;
}

/** live が中身として同じか。同じなら前の物を使い、末尾の行を描き直さない */
export function sameLive(a: Live | null | undefined, b: Live | null | undefined): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** 保存してある会話（Rust の conversation_cache、src-tauri/src/offline.rs）。ネットが切れても出せるよう、開いたセッションの分を持つ */
export type ConvCache = { savedAt: number; total: number; items: ConvItem[] };

/** 時刻を「11/13 09:05」の形にする（保存した時刻の表示） */
export function savedLabel(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const p = (x: number) => String(x).padStart(2, "0");
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return new Date(now).toDateString() === d.toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

/** 差分を足した一覧。増えていなければ prev をそのまま返す（描き直さない） */
export function mergeConv(prev: ConvItem[], d: ConvDelta, keep = KEEP_CONV): ConvItem[] {
  if (d.reset) return d.items.length > keep ? d.items.slice(-keep) : d.items;
  // 取得が重なって同じ差分が2回届いても、持っている番号より後だけを足す
  const last = prev[prev.length - 1]?.n ?? -1;
  const add = d.items.filter((x) => (x.n ?? Infinity) > last);
  if (!add.length) return prev;
  const next = prev.concat(add);
  return next.length > keep ? next.slice(-keep) : next;
}

/** 全部の一覧から、Rust と同じ形の差分を作る（ブラウザ表示の仮の会話とモック用） */
export function deltaOf(all: ConvItem[], since: number | null | undefined): ConvDelta {
  const items = all.map((x, n) => ({ ...x, n }));
  if (since == null || since > all.length) return { items: items.slice(-KEEP_CONV), total: all.length, reset: true };
  return { items: items.slice(since), total: all.length, reset: false };
}

/**
 * 送ったばかりの文の仮の項目。after は送り始めたときに持っていた最後の番号で、これより後に届いた発言とだけ比べる。
 * sentMs は送れた時刻（ms）。/ のコマンドの仮の項目を古くする（ageCommands）のに使う
 */
export type PendingItem = ConvItem & { after: number; sentMs?: number };

/** 送れた文の仮の項目（届けた・まだ読まれていない） */
export function sentItem(text: string, after: number, now = Date.now()): PendingItem {
  return { role: "user", text, pending: true, at: new Date(now).toISOString(), after, sentMs: now };
}

/**
 * / のコマンドの仮の項目を、送ってから CMD_SETTLE_MS たっても会話に出ず、相手が作業中でないときに古くする（#338）。
 * 記録に残らないコマンドで「届けた・まだ読まれていない」が残り続けないよう、印だけ外して after の位置に残す（withNotes が置く）。
 * 後で会話に出たら settlePending が消す。記録に残るコマンドは、送った直後の取り直しで出なければ5秒後の取り直しで出る（2026-11-30 の開発版の実測）ので、その3倍にした。
 * 作業中（/compact の要約やスキルの実行）は待つ。変わらなければ pending をそのまま返す
 */
export const CMD_SETTLE_MS = 15_000;
export function ageCommands(pending: PendingItem[], now: number, working: boolean): PendingItem[] {
  if (working) return pending;
  let changed = false;
  const out = pending.map((x) => {
    if (!x.pending || x.queued || x.sentMs === undefined || !isSlashCommand(x.text) || now - x.sentMs < CMD_SETTLE_MS) return x;
    changed = true;
    return { ...x, pending: false };
  });
  return changed ? out : pending;
}

/** 次に ageCommands で古くなる時刻。待つ / のコマンドの仮の項目が無ければ null */
export function nextCommandAge(pending: PendingItem[]): number | null {
  const ts = pending.filter((x) => x.pending && !x.queued && x.sentMs !== undefined && isSlashCommand(x.text)).map((x) => x.sentMs! + CMD_SETTLE_MS);
  return ts.length ? Math.min(...ts) : null;
}

/**
 * 画面だけで出す印（チャットからコマンドを実行した、#97）。会話の保存（conversation_cache）には入れない。
 * after は実行したときに持っていた最後の番号で、それより後の項目（と、番号の無い送ったばかりの項目）の前に置く
 */
export function withNotes(items: ConvItem[], notes: PendingItem[]): ConvItem[] {
  if (!notes.length) return items;
  const out: ConvItem[] = [];
  let k = 0;
  for (const x of items) {
    while (k < notes.length && (x.n === undefined || x.n > notes[k].after)) out.push(notes[k++]);
    out.push(x);
  }
  while (k < notes.length) out.push(notes[k++]);
  return out;
}

/**
 * -p の子（kind node）の会話には、送った文の user が出ない（#55。ccn の messages は assistant と result だけを返す）。
 * settlePending では消えないので、送り始めたあとに assistant の返事が出たら「届けた・まだ読まれていない」の印だけ外し、
 * after の位置に残す（withNotes が置く）。変わらなければ pending をそのまま返す
 */
export function answerPending(items: ConvItem[], pending: PendingItem[]): PendingItem[] {
  if (!pending.some((x) => x.pending)) return pending;
  let changed = false;
  const out = pending.map((x) => {
    if (!x.pending || !items.some((y) => (y.n ?? -1) > x.after && y.role === "assistant")) return x;
    changed = true;
    return { ...x, pending: false };
  });
  return changed ? out : pending;
}

/**
 * 画像のファイルのパス。文の頭か空白の直後で、/ か ~ から始まるもの（空白は \ 付きか、引用符で囲んだもの）。
 * CLI は読める画像のパスを [Image #3] の添付に置き換える
 */
const IMAGE_PATH = /(^|\s)(?:'[/~][^'\n]*\.(?:png|jpe?g|gif|webp)'|"[/~][^"\n]*\.(?:png|jpe?g|gif|webp)"|[/~](?:\\ |[^\s'"])*\.(?:png|jpe?g|gif|webp))(?=\s|$)/gi;
/**
 * 比べる形にそろえる。空白の並びを1つにし（端末に貼ると改行や行末の空白が変わる）、画像のパスと [Image #3] の印を除く
 * （送った文のパスが、会話ではパスのままのことも印になることもある、#69）
 */
const canon = (s: string) => builtinName(s.replace(/\[Image #\d+\]/g, " ").replace(IMAGE_PATH, "$1 ").replace(/\s+/g, " ").trim());
/** 組み込みのコマンドの別名を元の名前にそろえる。記録には元の名前で残る（#338。/reset は /clear として残る想定。別名ごとには確かめていない） */
const builtinName = (s: string) => {
  const m = /^\/(\S+)/.exec(s);
  const c = m && BUILTINS.find((x) => x.aliases?.includes(m[1]));
  return c ? `/${c.name}${s.slice(m![0].length)}` : s;
};
const sameText = (a: string, b: string) => canon(a) === canon(b);

/**
 * 会話に出た仮の項目を消す（#69）。送った順に1件ずつ、まだ使っていない user の発言と突き合わせる（同じ「はい」を2回送っても1件ずつ消す）。
 * 後に送った文が会話に出たら、それより前に送った仮の項目も消す。CLI は届いた順に文を取り込むので、前の文も取り込まれている。
 * 前の文の形が会話で変わっていて（[Image #1] など）突き合わせられなくても、仮の項目が後の発言より下に残らない。
 * 変わらなければ pending をそのまま返す
 */
export function settlePending(items: ConvItem[], pending: PendingItem[]): PendingItem[] {
  if (!pending.length) return pending;
  const used = new Set<number>();
  let last = -1;
  pending.forEach((x, i) => {
    const hit = items.findIndex((y, j) => !used.has(j) && (y.n ?? -1) > x.after && y.role === "user" && sameText(y.text, x.text));
    if (hit >= 0) { used.add(hit); last = i; }
  });
  return last < 0 ? pending : pending.slice(last + 1);
}

/**
 * 送ったばかりの文を、送った先のセッション id ごとに持つ（#178）。
 * 送信の await の間に別の子へ切り替えても、送った文は送った先の一覧に入り、切り替えた先の会話には出ない
 */
export type PendingBy = Record<string, PendingItem[]>;
const NO_PENDING: PendingItem[] = [];

/** そのセッションの一覧。無ければいつも同じ空の配列を返す（描き直さない） */
export function pendingOf(by: PendingBy, sid: string | undefined): PendingItem[] {
  return (sid !== undefined && by[sid]) || NO_PENDING;
}

/** 送った先の一覧の末尾に足す。ほかのセッションの一覧は同じものを残す */
export function addPending(by: PendingBy, sid: string, item: PendingItem): PendingBy {
  return { ...by, [sid]: [...pendingOf(by, sid), item] };
}

/** そのセッションの一覧を f で替える。変わらなければ by をそのまま返し、空になったら id ごと消す */
export function updatePending(by: PendingBy, sid: string, f: (p: PendingItem[]) => PendingItem[]): PendingBy {
  const prev = pendingOf(by, sid);
  const next = f(prev);
  if (next === prev) return by;
  if (!next.length) return dropPending(by, sid);
  return { ...by, [sid]: next };
}

/** そのセッションの一覧を捨てる。無ければ by をそのまま返す */
export function dropPending(by: PendingBy, sid: string): PendingBy {
  if (!(sid in by)) return by;
  const { [sid]: _, ...rest } = by;
  return rest;
}

/**
 * 会話の末尾に出す順番待ちの文。作業中と承認待ちのときだけ出す（止まっているのに残った待ちは出さない）。
 * このアプリから送った文も同じ待ちに入るので、同じ文の「届けた」の仮の項目は、待ちの項目に置き換える
 */
export function withQueued(waiting: PendingItem[], liveQueued: ConvItem[] | undefined, running: boolean): { waiting: PendingItem[]; queued: ConvItem[] } {
  const q = running ? liveQueued ?? [] : [];
  if (!q.length) return { waiting, queued: [] };
  const texts = new Set(q.map((x) => x.text.trim()));
  const rest = waiting.filter((x) => !texts.has(x.text.trim()));
  return { waiting: rest.length === waiting.length ? waiting : rest, queued: q.map((x) => ({ ...x, pending: true, queued: true })) };
}
