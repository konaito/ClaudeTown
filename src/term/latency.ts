// 操作の反応の計測（#349）。開発版の bench モード（?bench=latency）で、本人がよく使う操作を DOM の出来事で起こし、
// 結果が画面に出て描かれるまでの時間を測る。外から回すのは scripts/bench.ts の latency の場面。
//
// 測る操作（どれも本物の経路。App の setter は呼ばない）
//   select     町のカード（.card か .mini）を click してから、右パネルの見出しがその子の名前になり、カードに選んだ印が付くまで
//   open-chat  長い会話の子（?talk=、Rust が残すのは80件）のカードを click してから、会話の欄にその子の最後の発言が出るまで（パネルの切り替え）
//   tab-state  右パネルの「状態」のタブを click してから、状態の欄が出るまで
//   tab-chat   「チャット」のタブを click してから、会話の欄に最後の発言が出るまで
//   slash      入力欄に / を入れてから（input の出来事）、補完の一覧（.cmp-menu）が出るまで
//   send       入力欄に文を入れて Enter を押してから、会話の欄にその文の吹き出しが出るまで（仮の吹き出しでもよい）
//   send-real  同じ Enter から、その文が Claude Code の記録（代役が書く jsonl）から読んだ吹き出し（仮でないもの）になるまで
//   send-clear 同じ Enter から、入力欄が空になるまで
// 時刻はどれも performance.now()。始点は出来事を起こす直前、終点は条件が真になった後の最初の requestAnimationFrame の、次のタスク（描いた後）。
// 合成の出来事なので、OS の入力の処理と、WebKit が画面に出すまでの合成の時間は含まない。
// 1回ごとに {"bench":"latency","op","ms","domMs","ok"} を perf_log に書く。終わったら {"bench":"latency","done":true}。
import { call } from "../bridge";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const q = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const qa = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
/** 1回の上限。超えたら ok: false で記録する */
const TIMEOUT_MS = 15_000;

/** 描いた後。rAF は次の描画の直前に呼ばれるので、その後のタスクまで待つ。窓が隠れて rAF が止まったら、1秒で諦めて false */
const painted = () => new Promise<boolean>((r) => {
  const to = setTimeout(() => r(false), 1000);
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(to); r(true); }, 0));
});

/** t0 から cond が真になるまで。DOM が変わるたびと 8ms ごとに見る。真になった時刻と、描いた後の時刻を返す */
type Took = { ok: boolean; domMs: number; ms: number; hidden?: string };
async function until(t0: number, cond: () => boolean): Promise<Took> {
  let hit = cond() ? performance.now() : 0;
  if (!hit) {
    hit = await new Promise<number>((resolve) => {
      let done = false;
      const check = () => { if (done) return; if (cond()) { done = true; mo.disconnect(); clearInterval(iv); clearTimeout(to); resolve(performance.now()); } };
      const mo = new MutationObserver(check);
      mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      const iv = setInterval(check, 8);
      const to = setTimeout(() => { if (!done) { done = true; mo.disconnect(); clearInterval(iv); resolve(0); } }, TIMEOUT_MS);
    });
  }
  if (!hit) return { ok: false, domMs: TIMEOUT_MS, ms: TIMEOUT_MS };
  if (!(await painted())) return { ok: false, domMs: +(hit - t0).toFixed(2), ms: TIMEOUT_MS, hidden: document.visibilityState };
  return { ok: true, domMs: +(hit - t0).toFixed(2), ms: +(performance.now() - t0).toFixed(2) };
}

const setValue = (el: HTMLTextAreaElement, v: string) => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
const box = () => q<HTMLTextAreaElement>(".panel .composer textarea");
const headName = () => q(".panel .p-head .pn")?.textContent ?? "";
/** 町のカードの押す所と名前。小さい子（.mini）とカード（.card）のどちらか */
function cardOf(id: string) {
  const body = q(`.fnode-body[data-aid="${id}"]`);
  const hit = body && (q(".card", body) ?? q(".mini", body));
  const name = body && (q(".cname", body)?.textContent ?? q(".mini-name", body)?.textContent ?? "");
  return hit ? { el: hit, name: name ?? "" } : null;
}
const lastMsg = () => { const m = qa(".panel .talk .msg"); return m[m.length - 1]?.textContent ?? ""; };

type Log = (o: object) => Promise<unknown>;

export async function runLatency(o: {
  rounds: number; talk: string; chat: string; log: Log;
  /** 町の一覧に載るまで選び直すための口（測る操作には使わない） */
  select: (id: string | null) => void;
}) {
  const { rounds, talk, chat, log } = o;
  const rec = async (op: string, r: Took, extra: object = {}) => log({ op, ...r, ...extra });
  // 町に出ている人。長い会話の子と、代役の子のほか、先頭から6人を順に選ぶ
  for (let i = 0; i < 120 && !(cardOf(talk) && cardOf(chat)); i++) await sleep(500);
  if (!cardOf(talk) || !cardOf(chat)) throw new Error(`町に計測の子が出ない（talk ${!!cardOf(talk)}、chat ${!!cardOf(chat)}）`);
  const others = [...new Set(qa(".fnode-body[data-aid]").map((e) => e.dataset.aid!))].filter((id) => id !== talk && id !== chat).slice(0, 6);
  // 長い会話の最後の発言を覚える（会話の欄が開いた印に使う）
  cardOf(talk)!.el.click();
  await until(performance.now(), () => headName() === cardOf(talk)!.name && qa(".panel .talk .msg").length > 0);
  await sleep(1500);
  const tail = lastMsg().slice(0, 40);
  await log({ prep: true, others: others.length, tail, vis: document.visibilityState });

  let seq = 0;
  for (let round = 0; round < rounds; round++) {
    // select: 町のカードを押す
    for (let k = 0; k < 3; k++) {
      const aid = others[(round * 3 + k) % others.length];
      const c = cardOf(aid);
      if (!c) continue;
      const t0 = performance.now();
      c.el.click();
      await rec("select", await until(t0, () => headName() === c.name && !!q(`.fnode.open .fnode-body[data-aid="${aid}"]`)), { round });
      await sleep(300);
    }
    // open-chat: 長い会話の子へ切り替える
    {
      const c = cardOf(talk)!;
      const t0 = performance.now();
      c.el.click();
      await rec("open-chat", await until(t0, () => headName() === c.name && lastMsg().startsWith(tail)), { round });
      await sleep(300);
    }
    // tab-state、tab-chat
    {
      const tabs = () => qa<HTMLButtonElement>(".panel .tabs button");
      let t0 = performance.now();
      tabs().find((b) => b.textContent === "状態")!.click();
      await rec("tab-state", await until(t0, () => !q(".panel .talk") && tabs().find((b) => b.classList.contains("on"))?.textContent === "状態"), { round });
      await sleep(300);
      t0 = performance.now();
      tabs().find((b) => b.textContent === "チャット")!.click();
      await rec("tab-chat", await until(t0, () => lastMsg().startsWith(tail)), { round });
      await sleep(300);
    }
    // 代役の子を開く（測らない）
    {
      const c = cardOf(chat)!;
      c.el.click();
      await until(performance.now(), () => headName() === c.name && !!box() && !box()!.disabled);
      await sleep(500);
    }
    // slash: / を入れて補完の一覧が出るまで。測り終えたら空に戻して、一覧が消えるのを待つ
    {
      const el = box()!;
      el.focus();
      const t0 = performance.now();
      setValue(el, "/");
      await rec("slash", await until(t0, () => qa(".panel .cmp-menu > *").length > 0), { round, items: qa(".panel .cmp-menu > *").length });
      setValue(el, "");
      await until(performance.now(), () => !q(".panel .cmp-menu"));
      await sleep(300);
    }
    // send、send-real、send-clear: 文を入れて Enter
    {
      const token = `計測 ${round}-${++seq}-${Math.random().toString(36).slice(2, 7)}`;
      const el = box()!;
      for (let i = 0; i < 100 && (el.disabled || el.value); i++) await sleep(50);
      setValue(el, token);
      await sleep(200);
      const mine = () => qa(".panel .talk .msg.me").filter((m) => m.textContent?.includes(token));
      let clear: Took | null = null;
      const t0 = performance.now();
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      const watchClear = until(t0, () => box()?.value === "").then((r) => { clear = r; });
      await rec("send", await until(t0, () => mine().length > 0), { round, token });
      await rec("send-real", await until(t0, () => mine().some((m) => !m.classList.contains("pending"))), { round, token });
      await watchClear;
      await rec("send-clear", clear!, { round, token });
      await sleep(500);
    }
  }
  await log({ done: true });
}

/** 代役の子を立てて、入力を受け付けるまで待つ。立てた id を返す */
export async function startChat(cwd: string, name: string | null, select: (id: string | null) => void) {
  const r = await call<{ id: string }>("create_session", { cwd, name, cols: 120, rows: 40 });
  // 起動の印を見てから3秒は Booting（composer.rs の gate_of）。booted になるまで待つ
  for (let i = 0; i < 120; i++) {
    const b = await call<{ booted?: boolean }>("boot_status", { sessionId: r.id }).catch(() => null);
    if (b?.booted) break;
    await sleep(500);
  }
  // 一覧に載るまで待つ（載る前の select は外れる）
  for (let i = 0; i < 60 && !q(`.fnode-body[data-aid="${r.id}"]`); i++) await sleep(500);
  select(null);
  return r.id;
}
