// 開発版だけで使う、ターミナルを開くまでの自動の計測（#18）。
// 開発版の URL に ?bench=new|open|all&n=<回数> を付けると、起動して一覧が読めた3秒後から次を回す。
// - new: 「新しい世帯」のボタンを押し、右パネルのチャットの入力欄にフォーカスが入るまでを測る（端末は開かない）。測り終えたら、作ったセッションだけを止める
// - open: 自分で作ったセッション1つを、選び直して右クリックと同じ操作で開き直し、❯ が見えるまでを測る
// - all: new を n 回、続けて最後に作ったセッションで open を n 回
// - watch: 40秒、1秒ごとに町の人数と赤い帯とトーストを記録する
// - menu: メニューバー（#300）を外から AX で押したときの画面の動き（タブ、左のペイン、拡大率、設定、素材、キーの一覧、フォーカス）を、変わったときに記録する
// - resize: 新しい世帯の右パネルの境目をドラッグし、claude が新しい幅で描き直すまでを測る（#19）
// - cpu: ?sid=<セッション> のターミナルを開いたまま30秒、IPC の回数を数える（#8、#9）
// - order: ?sid=<セッション> のチャットを開き、子が作業中になったら、入力欄から ?a= と ?b= の2通を続けて送る。?secs=<秒>（既定 90）のあいだ1秒ごとに、
//   会話の欄の吹き出しの並び（自分の文と、仮の吹き出しか）を記録する（#69、送った順と出る順が入れ替わらないか）
// - drop: ?sid=<セッション> のチャットを開き、?file=<パス> を落としたときと同じドロップの出来事（tauri://drag-drop）を起こす。
//   入力欄に入ったパスを記録し、?ask= を続けて送る（#69、一時の場所のファイルを写したパスが入り、子が読めるか）
// - boot: ?cwd=<一時の場所> に新しい世帯を立て、claude の起動を待たずに入力欄から ?text= を送る（起動前に送った文を預かるか）。
//   1秒ごとに、見出しの札、入力欄の案内、預かった文の吹き出し、出口の案内、届けたの吹き出し、トーストを outerHTML から記録する。
//   ?answer=1 なら、10秒たっても預かったままのとき、信頼の確認の画面に Yes（↓と Enter）を答える。cwd が一時の場所（/var/folders）のときだけ答える
// - scene: 軽さの計測（#2）。場面（scene=idle|hidden|minimized|terminal|talk|town|startup）を用意して ready を書き、
//   wait（ms）たったら post を書く。CPU とメモリは外から ps で測る。測っている間は、ここでは何も回さない。
//   外から回すのは scripts/bench.ts（合成の ~/.claude で町を作る、#187）。terminal は ?sid= が無ければ ?cwd= に新しい世帯を立て
//   （FC_CLAUDE_BIN の代役が決まった出力を流す）、そのターミナルを開く。startup は idle と同じで、起動の時刻だけを使う（#187）
// - views: 中央のペインのビュー（#343）の切り替えで、セッションと端末が作り直されないかを見る。?cwd= があればそこに新しい世帯を立てて端末を開き、
//   切り替えのボタン（.vs-btn）を ?rounds=（既定 3）周押す。1回ごとに、画面に出た人の id の集合、開いている端末の xterm が同じものか、
//   押した間に呼んだ Rust の命令の数（term_open、create_session など）を記録する。?shots=<ms> なら各ビューでその時間止まり、外から撮れるようにする。
//   ?end=<ビュー> で最後にそのビューを選んで終わる（次の起動で戻るかを ?probe=1 の起動で見る。probe は戻ったビューを記録するだけ）
// - latency: 操作の反応（#349）。町のカードを押す、パネルとタブの切り替え、/ の補完、チャットの送信を、DOM の出来事で起こして画面に出るまでを測る。
//   ?cwd= に代役の claude の世帯を立て、?talk= に長い会話の子の id、?n= に周回の数。中身は src/term/latency.ts
// 結果は perf.ts が1回ごとに perf_log に書く。作るセッションには name に bench-ct-term を付ける。
// 引数は URL（?bench=…）か、環境変数 VITE_FC_BENCH（"bench=scene&scene=idle" の形）で渡す。
// 環境変数なら devUrl を変えずに済むので、場面ごとに Rust を組み直さない（devUrl は Rust に埋め込まれる）
import { useEffect, useRef } from "react";
import { call } from "../bridge";
import { perfCalls, perfCounters, perfNext, perfTerm, perfWaitingPrompt } from "./perf";
import { measureScene } from "./sceneWindow";
import { runLatency, startChat } from "./latency";

const fromEnv = import.meta.env.DEV ? (import.meta.env.VITE_FC_BENCH as string | undefined) : undefined;
/** 計測の引数。開発版だけで読む */
export const benchParams = new URLSearchParams(fromEnv ?? (typeof location !== "undefined" ? location.search : ""));
const params = benchParams;
const mode = import.meta.env.DEV ? params.get("bench") : null;

/** 計測中に作るセッションの名前。計測していなければ null（名前を送らない） */
export const benchName = () => (mode ? "bench-ct-term" : null);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useBench(h: { ready: boolean; select: (id: string | null) => void; focusId: (id: string) => void }) {
  const latest = useRef(h);
  latest.current = h;
  const started = useRef(false);
  // 窓の最初の描画の時刻（#187）。App の最初のコミット（町の枠だけで、一覧はまだ）の後の最初の requestAnimationFrame。
  // 窓が隠れていると rAF が止まり、0 のまま残る
  useEffect(() => {
    if (mode === "scene" && !shellPaintedAt) requestAnimationFrame(() => { if (!shellPaintedAt) shellPaintedAt = Date.now(); });
  }, []);
  useEffect(() => {
    if (!mode || !h.ready || started.current) return;
    started.current = true;
    // 一覧を読んで町を描いた最初の描画の時刻（起動の時間に使う。Rust が書く procStartMs との差）
    if (mode === "scene") requestAnimationFrame(() => { paintedAt = Date.now(); });
    run(() => latest.current).catch((e) => call("perf_log", { line: JSON.stringify({ bench: "error", message: String(e) }) }));
  }, [h.ready]);
}

let paintedAt = 0;
let shellPaintedAt = 0;

/** ms のあいだ requestAnimationFrame が何回呼ばれたか（1秒あたり）。窓が隠れていれば 0 になる */
async function fps(ms: number) {
  let frames = 0, on = true;
  const raf = () => { if (!on) return; frames++; requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  await sleep(ms);
  on = false;
  return +((frames * 1000) / ms).toFixed(1);
}

async function run(h: () => { select: (id: string | null) => void; focusId: (id: string) => void }) {
  const n = Number(params.get("n") ?? 5);
  const mine: string[] = [];
  const log = (o: object) => call("perf_log", { line: JSON.stringify({ bench: mode, ...o }) });
  await sleep(3000);
  try {
    if (mode === "latency") {
      // 操作の反応（#349、src/term/latency.ts）。?cwd= に代役の claude（scripts/bench-chat-claude.ts）の世帯を立て、?talk= は長い会話の子
      const id = await startChat(params.get("cwd") ?? "", benchName(), h().select);
      mine.push(id);
      await log({ chat: id });
      await runLatency({ rounds: n, talk: params.get("talk") ?? "", chat: id, log, select: h().select });
      return;
    }
    if (mode === "views") {
      await runViews(h, log, mine);
      return;
    }
    if (mode === "scene") {
      const scene = params.get("scene") ?? "idle";
      const sid = params.get("sid") ?? "";
      // 見え方が途中で変わったら記録する（見えている前提の場面で隠れた回を、bench.ts が無効にする）
      const vis: { at: number; state: string }[] = [];
      // その場でも1行書く。scripts/bench.ts はこれを見て、見えるはずの場面で隠れた回をすぐ打ち切る
      const onVis = () => { vis.push({ at: Date.now(), state: document.visibilityState }); log({ visChange: document.visibilityState, at: Date.now() }); };
      document.addEventListener("visibilitychange", onVis);
      if (scene === "terminal") {
        let id = sid;
        if (!id) {
          const cwd = params.get("cwd");
          if (!cwd) throw new Error("terminal の場面には ?sid= か ?cwd= が要る");
          const r = await call<{ id: string }>("create_session", { cwd, name: benchName(), cols: 120, rows: 40 });
          mine.push(r.id);
          id = r.id;
        }
        // 開いたときの計測（perf.ts の open の流れ）が終わるまで待つ。終わるまでは perf_ping を20ms ごとに回している。
        // 作った直後は一覧に載っておらず focusId が何もしないので、開く流れが始まるまで繰り返す
        let got = false;
        const opened = perfNext().then(() => { got = true; });
        for (let k = 0; k < 40 && !got && !perfWaitingPrompt(id); k++) { h().focusId(id); await sleep(250); }
        await Promise.race([opened, sleep(25000)]);
      } else if (scene === "talk") {
        h().select(sid);
      } else if (scene === "hidden" || scene === "minimized") {
        await call("perf_window", { op: scene === "hidden" ? "hide" : "minimize" });
      }
      await sleep(3000);
      // 数える区間と割る秒数をそろえる（#216）。順序は sceneWindow.ts にある
      const wait = Number(params.get("wait") ?? 65000);
      const post = await measureScene({ now: Date.now, counts: () => ({ ipc: perfCounters.ipc, bytes: perfCounters.bytes }), sleep, fps }, wait,
        async (f) => log({ ready: true, scene, at: Date.now(), paintedAt, shellPaintedAt, navStartMs: Math.round(performance.timeOrigin), vis: document.visibilityState, focus: document.hasFocus(), fps: await f(), renderer: perfCounters.renderer || null }),
        () => ({ post: true, scene, at: Date.now(), vis: document.visibilityState, visEvents: vis }));
      await log(post);
      document.removeEventListener("visibilitychange", onVis);
      return;
    }
    // cpu: ?sid=<セッション> のターミナルを開いたまま、5秒置いてから30秒、IPC の回数を数える。CPU 時間は外から ps で測る。
    // 窓が裏にあると WebKit が描画を止めるので、FC_BENCH_TOP=1 で起動して最前面に出す（lib.rs の setup）
    // resize: 新しい世帯を1つ作り、右パネルの境目をドラッグして広げてから狭め、claude が新しい幅で描き直すまでを測る（#19）
    if (mode === "resize") {
      const done = perfNext();
      document.querySelector<HTMLButtonElement>("button.new-house")?.click();
      const r = await done;
      if (!r.id) throw new Error("作れなかった");
      mine.push(r.id);
      // 新しい世帯を作ると右パネルはチャットになる（#31）。右クリックと同じ操作で端末を開き、❯ が見えてから測る。
      // 作った直後は一覧に載っておらず focusId が何もしないので、開く流れが始まるまで繰り返す
      let got = false;
      const opened = perfNext().then(() => { got = true; });
      for (let k = 0; k < 40 && !got && !perfWaitingPrompt(r.id); k++) { h().focusId(r.id); await sleep(250); }
      await Promise.race([opened, sleep(25000)]);
      await sleep(3000);
      for (const dx of [-250, 250, -120]) {
        await log({ resize: dx, ...(await dragAndWatch(dx)) });
        await sleep(2000);
      }
      // 開き直したときの replay が新しい幅になっているか
      h().select(null);
      await sleep(1000);
      const re = perfNext();
      h().focusId(r.id);
      await re;
      await sleep(800);
      await log({ reopen: true, cols: perfTerm.current?.cols, rules: rules() });
      // ほかの画面が大きさを変えた（ここでは自分の書き手で送って真似る）。こちらは合わせるだけで、送り返さない。
      // 狭い相手（50×20）と、右パネルより広い相手（200×50）の2通り
      const t = perfTerm.current!;
      const mine0 = `${t.cols}x${t.rows}`;
      for (const [cols, rows] of [[50, 20], [200, 50]]) {
        const r0 = perfCounters.resizes;
        await call("term_resize", { sessionId: r.id, cols, rows });
        await sleep(3000);
        // 窓から離れて戻る（claude はフォーカスの報告を有効にしているので、ESC[O と ESC[I が onData に流れる）
        t.blur();
        await sleep(300);
        t.focus();
        await sleep(1500);
        const box = document.querySelector(".term")?.getBoundingClientRect();
        const screen = document.querySelector(".term .xterm-screen")?.getBoundingClientRect();
        await log({ foreign: `${cols}x${rows}`, xterm: `${t.cols}x${t.rows}`, sentBackAfterBlur: perfCounters.resizes - r0, rules: rules(),
          // 相手が広いと、xterm の画面が欄からはみ出す（はみ出した分は見えない）
          overflowPx: box && screen ? Math.round(screen.width - box.width) : null });
        // 本人がここで打つと、こちらの大きさに戻す
        t.textarea?.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
        t.input(" ");
        await sleep(3000);
        await log({ typed: true, xterm: `${t.cols}x${t.rows}`, mine: mine0, sent: perfCounters.resizes - r0, rules: rules() });
        t.input("\x7f");
        await sleep(1000);
      }
      return;
    }
    // menu: メニューバー（#300）を AX で押したときの画面の動きを、?secs=（既定 600）のあいだ0.5秒ごとに見て、変わったときだけ記録する。
    // 押すのは外から（scripts/menu-ax.ts press）。ここでは何も押さない。?sid= があれば、最初にそのセッションを選ぶ
    if (mode === "menu") {
      const sid = params.get("sid");
      if (sid) for (let i = 0; i < 10 && !document.querySelector(".tabs"); i++) { h().select(sid); await sleep(1000); }
      const end = Date.now() + Number(params.get("secs") ?? 600) * 1000;
      let last = "";
      // 開いたものは外から閉じられない（キーもクリックも送らない）ので、開いて3秒たったら、閉じるのと同じ操作をここでする。
      // 設定とキーの一覧は Esc、素材は「素材」のボタン。入力欄には ?text= の文を1回だけ入れておく（編集のメニューの確認用）
      const opened = new Map<string, number>();
      const closeAfter = (key: string, open: boolean, close: () => void) => {
        if (!open) { opened.delete(key); return; }
        const t = opened.get(key) ?? Date.now();
        opened.set(key, t);
        if (Date.now() - t > 3000) { opened.delete(key); close(); }
      };
      const esc = (el: EventTarget) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      let filled = false;
      while (Date.now() < end) {
        const ta = document.querySelector<HTMLTextAreaElement>(".composer textarea");
        if (ta && !ta.disabled && !filled && params.get("text")) {
          filled = true;
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(ta, params.get("text"));
          ta.dispatchEvent(new Event("input", { bubbles: true }));
        }
        closeAfter("settings", !!document.querySelector(".set-modal"), () => esc(window));
        closeAfter("credits", !!document.querySelector(".credit-pop"), () => document.querySelector<HTMLButtonElement>(".credit-btn")?.click());
        closeAfter("help", !!document.querySelector(".cmp-help"), () => { if (ta) esc(ta); });
        const a = document.activeElement as HTMLElement | null;
        const modal = document.querySelector<HTMLElement>(".set-modal");
        const st = {
          tab: document.querySelector(".tabs .on")?.textContent ?? null,
          tabs: [...document.querySelectorAll(".tabs button")].map((e) => e.textContent),
          houses: document.querySelector(".brand .side-toggle")?.getAttribute("aria-expanded"),
          zoom: document.querySelector(".zval")?.textContent ?? null,
          settings: !!modal, settingsTop: modal ? Math.round(modal.scrollTop) : null, update: !!document.querySelector(".set-update"),
          // 更新の欄が設定の画面の見えている範囲に入っているか（「アップデートを確認…」で開いたとき）
          updateShown: (() => { const u = document.querySelector(".set-update")?.getBoundingClientRect(); const m = modal?.getBoundingClientRect(); return u && m ? u.top >= m.top && u.bottom <= m.bottom + 1 : null; })(),
          credits: !!document.querySelector(".credit-pop"), help: !!document.querySelector(".cmp-help"),
          active: a ? `${a.tagName.toLowerCase()}${a.className ? `.${String(a.className).split(" ").join(".")}` : ""}${a.getAttribute("aria-label") ? `[${a.getAttribute("aria-label")}]` : ""}` : null,
          busy: document.querySelector(".nh-new")?.textContent ?? null,
          toasts: [...document.querySelectorAll(".toast")].map((e) => e.textContent),
          text: ta ? ta.value : null, sel: ta ? [ta.selectionStart, ta.selectionEnd] : null,
        };
        const j = JSON.stringify(st);
        if (j !== last) { last = j; await log({ at: new Date().toISOString().slice(11, 23), ...st }); }
        await sleep(500);
      }
      return;
    }
    // watch: 40秒、1秒ごとに町の人数と赤い帯を記録する（一覧の取得が失敗しても町が消えないかを見る）
    if (mode === "watch") {
      for (let i = 0; i < 40; i++) {
        await log({ t: i, at: new Date().toISOString().slice(11, 23), town: document.querySelector(".fam-title")?.textContent ?? "", banner: !!document.querySelector(".banner.bad"), toasts: [...document.querySelectorAll(".toast")].map((e) => e.textContent) });
        await sleep(1000);
      }
      return;
    }
    if (mode === "order") {
      h().select(params.get("sid"));
      const secs = Number(params.get("secs") ?? 90);
      const box = () => document.querySelector<HTMLTextAreaElement>(".panel .composer textarea");
      // React の入力欄に文を入れて Enter を押す。前の送信が終わって欄が空になるまで待つ（送信中は2通目を受けない）
      const type = async (body: string) => {
        for (let i = 0; i < 100 && (!box() || box()!.disabled || box()!.value); i++) await sleep(100);
        const el = box()!;
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, body);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        await sleep(200);
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      };
      const bubbles = () => [...document.querySelectorAll(".talk .msg.me")].slice(-6).map((e) => ({
        pending: e.classList.contains("pending"), text: (e.querySelector(".b")?.textContent ?? "").replace(/\s+/g, " ").slice(-40) }));
      // 作業中の子に続けて送る場面を作る。子が作業中になるまで（最大5分）待ってから送る
      for (let i = 0; i < 300 && document.querySelector(".panel .p-name .st")?.textContent !== "作業中"; i++) await sleep(1000);
      await sleep(2000);
      await type(params.get("a") ?? "一通目");
      await log({ sent: "a", at: new Date().toISOString().slice(11, 23) });
      await type(params.get("b") ?? "二通目");
      await log({ sent: "b", at: new Date().toISOString().slice(11, 23) });
      for (let i = 0; i < secs; i++) {
        await log({ t: i, at: new Date().toISOString().slice(11, 23), mood: document.querySelector(".panel .st")?.textContent ?? null, me: bubbles() });
        await sleep(1000);
      }
      return;
    }
    if (mode === "drop") {
      h().select(params.get("sid"));
      const box = () => document.querySelector<HTMLTextAreaElement>(".panel .composer textarea");
      for (let i = 0; i < 100 && (!box() || box()!.disabled); i++) await sleep(100);
      await sleep(1000);
      const { emit } = await import("@tauri-apps/api/event");
      await emit("tauri://drag-drop", { paths: [params.get("file") ?? ""], position: { x: 10, y: 10 } });
      for (let i = 0; i < 50 && !box()!.value; i++) await sleep(100);
      const dropped = box()!.value;
      await log({ dropped, error: document.querySelector(".banner.bad, .toast")?.textContent ?? null });
      if (!dropped) return;
      const el = box()!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, `${dropped}\n${params.get("ask") ?? ""}`);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      await sleep(200);
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      await sleep(1500);
      await log({ sent: true, left: box()?.value ?? null });
      // 送った文が会話に出て、仮の吹き出しが消えるか（CLI がパスを [Image #3] にしても突き合わせられるか）
      for (let i = 0; i < Number(params.get("secs") ?? 30); i++) {
        await log({ t: i, me: [...document.querySelectorAll(".talk .msg.me")].slice(-3).map((e) => ({
          pending: e.classList.contains("pending"), text: (e.querySelector(".b")?.textContent ?? "").replace(/\s+/g, " ").slice(0, 60) })) });
        await sleep(1000);
      }
      return;
    }
    if (mode === "cpu") {
      const sid = params.get("sid") ?? "";
      h().focusId(sid);
      await sleep(5000);
      const a = { ...perfCounters };
      // 描画の回数も数える。窓が隠れていると WebKit が描画を止め、描画の負荷が CPU に出ないので、その回は使わない
      let frames = 0, on = true;
      const raf = () => { if (!on) return; frames++; requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
      await log({ cpu_start: true });
      await sleep(30000);
      on = false;
      await log({ cpu_end: true, ipcPerSec: +((perfCounters.ipc - a.ipc) / 30).toFixed(1), charsPerSec: Math.round((perfCounters.bytes - a.bytes) / 30), fps: +(frames / 30).toFixed(1), renderer: perfCounters.renderer || "dom" });
      return;
    }
    if (mode === "boot") {
      const cwd = params.get("cwd") ?? "";
      const text = params.get("text") ?? "この文には「了解」とだけ返して";
      const r = await call<{ id: string }>("create_session", { cwd, name: benchName(), cols: 120, rows: 40 });
      mine.push(r.id);
      const t0 = Date.now();
      await log({ created: r.id, cwd });
      const q = <T extends Element>(sel: string) => document.querySelector<T>(sel);
      // 一覧に載るまで選び直す（載る前の select は外れる）
      for (let i = 0; i < 20 && !q(".composer textarea"); i++) { h().select(r.id); await sleep(250); }
      const look = (tag: string) => log({
        tag, ms: Date.now() - t0,
        head: q(".p-head .st")?.outerHTML ?? null,
        card: [...document.querySelectorAll(".card .st-boot")].length,
        placeholder: q<HTMLTextAreaElement>(".composer textarea")?.placeholder ?? null,
        waitBoot: [...document.querySelectorAll(".msg.me.pending")].map((e) => e.querySelector(".meta")?.textContent + "｜" + e.querySelector(".b")?.textContent),
        bootWait: q(".boot-wait .hint")?.textContent ?? null,
        kid: [...document.querySelectorAll(".msg.kid .b")].map((e) => e.textContent).slice(-1),
        toasts: [...document.querySelectorAll(".toast")].map((e) => e.textContent),
      });
      await look("before-send");
      // 入力欄に打って Enter を押したのと同じ（React の制御された textarea なので、値は prototype の setter で入れる）
      const ta = q<HTMLTextAreaElement>(".composer textarea");
      if (!ta) throw new Error("入力欄が無い");
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, text);
      ta.dispatchEvent(new Event("input", { bubbles: true }));
      await sleep(200);
      ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
      let answered = false;
      for (let i = 0; i < 60; i++) {
        await sleep(1000);
        await look(`t${i + 1}`);
        if (params.get("answer") && !answered && Date.now() - t0 > 10_000 && q(".boot-wait") && /^\/(private\/)?var\/folders\//.test(cwd)) {
          await call("term_input", { sessionId: r.id, text: "\x1b[B" });
          await sleep(300);
          await call("term_input", { sessionId: r.id, text: "\r" });
          answered = true;
          await log({ answered: true, ms: Date.now() - t0 });
        }
        if ([...document.querySelectorAll(".msg.kid .b")].some((e) => e.textContent?.includes("了解"))) break;
      }
      await look("end");
      return;
    }
    let last: string | null = null;
    if (mode === "new" || mode === "all" || mode === "open") {
      const rounds = mode === "open" ? 1 : n;
      for (let i = 0; i < rounds; i++) {
        const done = perfNext();
        const btn = document.querySelector<HTMLButtonElement>("button.new-house");
        if (!btn) throw new Error("新しい世帯のボタンが無い");
        btn.click();
        const r = await done;
        if (r.id) mine.push(r.id);
        last = r.id;
        await sleep(1500);
        // 最後の1つは open の計測に残す
        if (r.id && (mode === "new" || i < rounds - 1)) {
          h().select(null);
          await call("stop_session", { sessionId: r.id }).catch(() => {});
          await sleep(2500);
        }
      }
    }
    if ((mode === "open" || mode === "all") && last) {
      await sleep(2000);
      for (let i = 0; i < n; i++) {
        h().select(null);
        await sleep(1200);
        const done = perfNext();
        h().focusId(last);
        await done;
        await sleep(800);
      }
      // ?type=1: 1字ずつ待たずに term_input を投げ、打った順に届くかを見る（#3）。届いた画面は replay で確かめる
      if (params.get("type")) {
        const text = "ordercheck-0123456789abcdefghijklmnopqrstuvwxyz";
        for (const ch of text) call("term_input", { sessionId: last, text: ch });
        await sleep(1500);
        await log({ typed: text, id: last });
        await sleep(15000);
        await call("term_input", { sessionId: last, text: "\x15" });
      }
    }
  } finally {
    h().select(null);
    for (const id of mine) await call("stop_session", { sessionId: id }).catch(() => {});
    await log({ done: true, stopped: mine });
  }
}

/** 画面に出ている人の id（Family のカード、Linear の行、Kanban のカードの data-aid）。数と、並びによらない指紋 */
function shownIds() {
  const ids = [...new Set([...document.querySelectorAll("[data-aid]")].map((e) => e.getAttribute("data-aid") ?? ""))].sort();
  let h = 0;
  for (const c of ids.join(",")) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return { n: ids.length, hash: h >>> 0 };
}

/** いま出ているビュー。選んでいるボタンと、中央のペインにある容れ物の両方を見る */
function shownView() {
  const on = document.querySelector<HTMLElement>(".vs-btn.on")?.dataset.view ?? null;
  const dom = document.querySelector(".view-family") ? "family" : document.querySelector(".lv") ? "linear" : document.querySelector(".kb") ? "kanban" : null;
  return { on, dom, saved: localStorage.getItem("claude-town.view") };
}

/** views のモード（#343）。上の説明を見る */
async function runViews(h: () => { select: (id: string | null) => void; focusId: (id: string) => void }, log: (o: object) => Promise<unknown>, mine: string[]) {
  if (params.get("probe")) { await log({ probe: true, ...shownView(), ids: shownIds() }); return; }
  // Rust の命令の数（perf.ts の perfCalls。bridge の call、端末の term_open と term_close、町の見張りの town_watch が数える）
  const ipc = perfCalls;
  const town = async () => (await call<{ agents: { id: string }[] }>("snapshot")).agents.map((a) => a.id).sort();
  const cwd = params.get("cwd");
  let sid: string | null = null;
  if (cwd) {
    const r = await call<{ id: string }>("create_session", { cwd, name: benchName(), cols: 120, rows: 40 });
    mine.push(r.id);
    sid = r.id;
    for (let k = 0; k < 40 && !perfTerm.current; k++) { h().focusId(sid); await sleep(500); }
    await sleep(3000);
  }
  const term0 = perfTerm.current;
  const before = await town();
  const click = (v: string) => document.querySelector<HTMLButtonElement>(`.vs-btn[data-view="${v}"]`)?.click();
  const snap0 = { ...ipc };
  await log({ start: true, sid, term: !!term0, rustAgents: before.length, ...shownView(), ids: shownIds(), ipc: snap0 });
  const shots = Number(params.get("shots") ?? 0);
  const rounds = Number(params.get("rounds") ?? 3);
  let step = 0;
  for (let r = 0; r < rounds; r++) {
    for (const v of ["linear", "kanban", "family"]) {
      const was = { ...ipc };
      click(v);
      await sleep(1500);
      const d: Record<string, number> = {};
      for (const k of Object.keys(ipc)) if (ipc[k] !== (was[k] ?? 0)) d[k] = ipc[k] - (was[k] ?? 0);
      await log({ step: ++step, want: v, ...shownView(), ids: shownIds(), termSame: perfTerm.current === term0, selected: document.querySelector(".lr.sel, .kc.sel, .fnode.open")?.getAttribute("data-aid") ?? document.querySelector(".fnode.open [data-aid]")?.getAttribute("data-aid") ?? null, ipcDelta: d });
      if (shots && r === 0) { await log({ shot: v }); await sleep(shots); }
    }
  }
  const after = await town();
  await log({ end: true, rustAgentsBefore: before.length, rustAgentsAfter: after.length, sameAgents: before.join() === after.join(), termSame: perfTerm.current === term0,
    ipcTotal: Object.fromEntries(Object.keys(ipc).map((k) => [k, ipc[k] - (snap0[k] ?? 0)])) });
  const end = params.get("end");
  if (end) { click(end); await sleep(800); await log({ endView: shownView() }); }
}

/** 画面に見えている行のうち、横線（─ が10個以上続く行）の長さと、前の行の折り返しの続きになっている横線の数 */
function rules(): { widths: number[]; wrapped: number } {
  const t = perfTerm.current;
  if (!t) return { widths: [], wrapped: 0 };
  const b = t.buffer.active;
  const widths: number[] = [];
  let wrapped = 0;
  for (let y = 0; y < t.rows; y++) {
    const line = b.getLine(b.viewportY + y);
    const text = line?.translateToString(true) ?? "";
    const m = text.match(/─{10,}/);
    if (!m) continue;
    if (line?.isWrapped) wrapped++;
    widths.push(m[0].length);
  }
  return { widths, wrapped };
}

/** 右パネルの境目を dx（px）だけ、0.5秒かけてドラッグする。離してから、一番長い横線が新しい幅になるまでの時間を測る */
async function dragAndWatch(dx: number) {
  const t = perfTerm.current;
  const sep = document.querySelector<HTMLElement>(".split-handle");
  if (!t || !sep) return { error: "ターミナルか境目が無い" };
  const before = { cols: t.cols, rules: rules() };
  const r0 = perfCounters.resizes;
  const box = sep.getBoundingClientRect();
  const x0 = box.left + box.width / 2, y = box.top + box.height / 2;
  const ev = (type: string, x: number) => new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1 });
  // 一番長い横線（入力欄の上下の線）が今の幅になり、折り返しの続きの横線が無い（見出し付きの枠の線は短いので見ない）
  const clean = () => { const now = rules(); return now.wrapped === 0 && Math.max(0, ...now.widths) === t.cols; };
  // 大きさを送るたびに、送ってから画面が今の幅で揃うまでを測る。窓が隠れていると setTimeout が間引かれるので、
  // xterm が出力を解き終えたとき（onWriteParsed）に判定する
  const lat: number[] = [];
  let sentSeen = perfCounters.lastResizeAt;
  let waiting = false;
  const d = t.onWriteParsed(() => {
    if (perfCounters.lastResizeAt !== sentSeen) { sentSeen = perfCounters.lastResizeAt; waiting = true; }
    if (waiting && clean()) { lat.push(Math.round(performance.now() - sentSeen)); waiting = false; }
  });
  sep.dispatchEvent(ev("pointerdown", x0));
  for (let i = 1; i <= 10; i++) {
    document.dispatchEvent(ev("pointermove", x0 + (dx * i) / 10));
    await sleep(50);
  }
  document.dispatchEvent(ev("pointerup", x0 + dx));
  await sleep(4000);
  d.dispose();
  return {
    colsBefore: before.cols, colsAfter: t.cols, rulesBefore: before.rules, rulesAfter: rules(), cleanAtEnd: clean(),
    resizeCalls: perfCounters.resizes - r0,
    // 大きさを送ってから、claude の描き直しが届いて画面が揃うまで（ms）。送った回ごと
    redrawAfterSend: lat,
  };
}
