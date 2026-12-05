// チャット欄の「送信先」の行に置く、モデル、権限モード、effort の切り替え（#97、always-switch。effort は #291）。決まりは control.ts。
// 選択はいつでも押せる。今は替えられなければ予約し、予約中であることと、いつ替えるかを下に出す。今の値を選び直すと予約を取り消す。
// 今の値と予約は Rust の session_settings で読む（switch.rs）。アプリの端末は switch_session で替えるか予約する。
// アプリの外のセッションは、transcript から読んだ今の値を出し、選んだら代わりの手（そのターミナルで /model を打つ、など）を出す
import { useEffect, useRef, useState } from "react";
import { call as invoke } from "../bridge";
import type { Agent } from "../model";
import { effortOptions, LABEL, modelOptions, modeOptions, planOf, routeOf, type Plan, type What } from "./control";

type Cur = { model: string | null; mode: string | null; effort: string | null };
type Pend = { model?: string; mode?: string; effort?: string };
/** Rust の switch::status が返す形 */
type Settings = { model: string | null; permissionMode: string | null; effort?: string | null; pending: { model: string | null; permissionMode: string | null; effort?: string | null }; last: { what: What; value: string; ok: boolean; error?: string; at: number } | null };

export function SessionControls({ agent, onDone, onError }: {
  agent: Agent;
  onDone: (m: string) => void; onError: (m: string) => void;
}) {
  const route = routeOf(agent);
  const [cur, setCur] = useState<Cur>({ model: null, mode: null, effort: null });
  // アプリの端末の予約（Rust が持つ）
  const [appPend, setAppPend] = useState<Pend>({});
  const pend: Pend = route === "app" ? appPend : {};
  // 外から届ける口が無いセッションで選んだときの、代わりの手
  const [note, setNote] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // 最後の結果は1回だけ知らせる。開いたときに残っていた結果は知らせない
  const seenAt = useRef<number | null | undefined>(undefined);

  const take = (s: Settings) => {
    if (!alive.current || !s || typeof s !== "object") return;
    setCur({ model: str(s.model), mode: str(s.permissionMode), effort: str(s.effort) });
    setAppPend({ model: str(s.pending?.model) ?? undefined, mode: str(s.pending?.permissionMode) ?? undefined, effort: str(s.pending?.effort) ?? undefined });
    const at = s.last?.at ?? null;
    if (seenAt.current !== undefined && at && at !== seenAt.current && s.last) {
      const label = LABEL[s.last.what] ?? s.last.what;
      if (s.last.ok) onDone(`${agent.name} の${label}を ${s.last.value} にした`);
      else onError(`${agent.name}: ${label}を ${s.last.value} にできなかった: ${s.last.error ?? ""}`);
    }
    seenAt.current = at;
  };

  // 今の値。開いたとき、状態が変わったとき（承認に答えた後、計画の承認でモードが替わる）に読み直す。
  // アプリの端末で予約がある間は、1秒ごとに読む（当たったら予約が消える）
  const hasPend = !!(appPend.model || appPend.mode || appPend.effort);
  useEffect(() => {
    let on = true;
    const read = () => {
      invoke<Settings>("session_settings", { sessionId: agent.id }).then((s) => { if (on) take(s); }).catch(() => {});
    };
    read();
    const t = route === "app" && hasPend ? setInterval(read, 1000) : null;
    return () => { on = false; if (t) clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent.id, agent.state, route, hasPend]);

  const planFor = (what: What, v: string | null): Plan => planOf(agent, what, v);

  const choose = async (what: What, v: string) => {
    setNote(null);
    const now = cur[what];
    // 今の値を選び直したら、予約を取り消す
    if (v === now) {
      if (!pend[what]) return;
      if (route === "app") take(await invoke<Settings>("cancel_switch", { sessionId: agent.id, what }));
      onDone(`${agent.name} の${LABEL[what]}の予約を取り消した`);
      return;
    }
    const plan = planFor(what, v);
    if (plan.kind === "none") { setNote(plan.why); return; }
    try {
      take(await invoke<Settings>("switch_session", { sessionId: agent.id, model: what === "model" ? v : null, permissionMode: what === "mode" ? v : null, effort: what === "effort" ? v : null }));
    } catch (e) {
      onError(`${agent.name}: ${e}`);
    }
  };

  // 予約中の文。すぐ当てられる予約は「替えている」と出す（アプリの端末は、Rust の見張りが0.5秒以内に当てる）
  const lines: string[] = [];
  for (const what of ["model", "mode", "effort"] as What[]) {
    const v = pend[what];
    if (!v) continue;
    const p = planFor(what, v);
    const label = LABEL[what];
    lines.push(p.kind === "wait" ? `${label}を ${v} に予約した。${p.when}` : `${label}を ${v} に替えている`);
  }
  if (note) lines.push(note);

  const tip = (what: What) => {
    const label = LABEL[what];
    const p = planFor(what, null);
    if (p.kind === "none") return `${label}: ${p.why}`;
    const when = p.kind === "wait" ? `いまは替えられないので予約する（${p.when}）` : "すぐ替える";
    if (what === "effort") return `${label}を替える（${when}）。端末で /effort のピッカーを開いて s を押すのと同じで、このセッションだけに効く（新しいセッションの既定は変えない）`;
    return what === "model"
      ? `${label}を替える（${when}）。端末で /model のピッカーを開いて s を押すのと同じで、このセッションだけに効く（新しいセッションの既定は変えない）`
      : `${label}を替える（${when}）。端末で Shift+Tab を押すのと同じ。dontAsk は端末からは選べない`;
  };
  const shownModel = pend.model ?? cur.model;
  const shownMode = pend.mode ?? cur.mode;
  const shownEffort = pend.effort ?? cur.effort;
  return (
    <div className="sc">
      {lines.map((l) => <span key={l} className="sc-why" title={l}>{l}</span>)}
      <select className={`sc-sel ${pend.model ? "sc-pend" : ""}`} aria-label="モデル" value={shownModel ?? ""} title={tip("model")}
        onChange={(e) => { const v = e.target.value; if (v) void choose("model", v); }}>
        {!shownModel && <option value="">モデル</option>}
        {withCur(modelOptions(shownModel), cur.model).map((m) => <option key={m.value} value={m.value}>{m.value === cur.model && pend.model ? `${m.label}（今）` : m.label}</option>)}
      </select>
      <select className={`sc-sel ${pend.mode ? "sc-pend" : ""}`} aria-label="権限モード" value={shownMode ?? ""} title={tip("mode")}
        onChange={(e) => { const v = e.target.value; if (v) void choose("mode", v); }}>
        {!shownMode && <option value="">権限モード</option>}
        {withCur(modeOptions(shownMode), cur.mode).map((m) => <option key={m.value} value={m.value} title={(m as { title?: string }).title ?? m.label}>{m.value === cur.mode && pend.mode ? `${m.label}（今）` : m.label}</option>)}
      </select>
      <select className={`sc-sel ${pend.effort ? "sc-pend" : ""}`} aria-label="effort" value={shownEffort ?? ""} title={tip("effort")}
        onChange={(e) => { const v = e.target.value; if (v) void choose("effort", v); }}>
        {!shownEffort && <option value="">effort</option>}
        {withCur(effortOptions(shownEffort), cur.effort).map((m) => <option key={m.value} value={m.value} title={(m as { title?: string }).title ?? m.label}>{m.value === cur.effort && pend.effort ? `${m.label}（今）` : m.label}</option>)}
      </select>
    </div>
  );
}

/** 予約中は選択肢の先頭に予約の値が来るので、今の値が候補に無ければ（id のモデルなど）足す。選び直して取り消せるように */
function withCur<T extends { value: string; label: string }>(opts: T[], cur: string | null): T[] {
  if (!cur || opts.some((o) => o.value === cur)) return opts;
  return [{ value: cur, label: cur.replace(/^claude-/, "") } as T, ...opts];
}

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}
