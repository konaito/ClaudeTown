import { memo, useContext, useMemo } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { type Agent, type Mood, accountText, moodOf, nowOf, statusLabel, taskOf } from "../model";
import { Avatar, roleOf } from "../kid/Avatar";
import { CardActions } from "../card/CardActions";
import { KillCtx, LetterCtx } from "../contexts";
import { LETTER_IMG } from "../useLetterMarks";
import { ScrollEdgeGradient } from "../ScrollEdgeGradient";
import { Since } from "../Since";
import { ICON, STROKE } from "../icons";
import { type Row, type Sub, flatRows, sinceOf } from "./rows";
import { useScrollMemory } from "./scrollMemory";
import "./linear.css";

type Tree = Parameters<typeof flatRows>[0];

/**
 * Linear のビュー（#343）。町の全員を、親子をインデントだけで表した1本の一覧にする。世帯の枠、カード、つなぎ線は使わない。
 * 行を押すとチャット、右クリックで端末（Family のカードと同じ）。閉じるなどのボタンは、乗せたときとキーボードで入ったときにだけ出す。
 * 行は agent のオブジェクトが同じなら描き直さない（reuseSnap が変わらない人を使い回す）
 */
export function LinearView({ tree, collapsed, onToggle, selected, onSelect, onFocus }: {
  tree: Tree; collapsed: ReadonlySet<string>; onToggle: (id: string) => void; selected: string | null;
  onSelect: (a: Agent) => void; onFocus: (a: Agent) => void;
}) {
  const rows = useMemo(() => flatRows(tree, collapsed), [tree, collapsed]);
  const remember = useScrollMemory("linear");
  const { dying } = useContext(KillCtx);
  const letters = useContext(LetterCtx);
  return (
    <ScrollEdgeGradient className="lv" wrapClassName="seg-fill" strength="town" ref={remember}>
      <div className="lv-list" role="tree" aria-label="町の全員（親子の順）">
        {rows.map((r) => (
          <LinearRow key={r.agent.id} row={r} subKey={subKey(r.sub)} open={!collapsed.has(r.agent.id)} selected={selected === r.agent.id}
            dying={dying.get(r.agent.id)} letter={letters.has(r.agent.id)} onToggle={onToggle} onSelect={onSelect} onFocus={onFocus} />
        ))}
      </div>
    </ScrollEdgeGradient>
  );
}

/**
 * 作業の題の欄の文。承認待ちは何を承認するか（hook が needs に「承認待ち: 道具」と書く）、返事待ちは問いと返事の1行目、
 * 作業中は題だけ（使っている道具は title で見る）、完了と待機は題と最後の返事の1行目
 */
function line(mood: Mood, task: string, now: string | null): string {
  if (mood === "approval") return now ?? task;
  if (mood === "working" || !now) return task;
  return `${task} · ${now}`;
}

const subKey = (s: Sub | null) => (s ? `${s.total}/${s.working}/${s.needs}` : "");

type RowProps = {
  row: Row; subKey: string; open: boolean; selected: boolean; dying: number | undefined; letter: boolean;
  onToggle: (id: string) => void; onSelect: (a: Agent) => void; onFocus: (a: Agent) => void;
};

/** 人も深さも開け閉めも同じなら描き直さない。row は flatRows が毎回作り直すので、中身で比べる */
const sameRow = (a: RowProps, b: RowProps) => a.row.agent === b.row.agent && a.row.depth === b.row.depth && a.row.hasKids === b.row.hasKids
  && a.row.first === b.row.first && a.subKey === b.subKey && a.open === b.open && a.selected === b.selected && a.dying === b.dying
  && a.letter === b.letter && a.onToggle === b.onToggle && a.onSelect === b.onSelect && a.onFocus === b.onFocus;

const LinearRow = memo(function LinearRow({ row, open, selected, dying, letter, onToggle, onSelect, onFocus }: RowProps) {
  const { agent: a, depth, hasKids, first, sub } = row;
  const mood = moodOf(a);
  const task = taskOf(a, mood);
  const now = nowOf(a, mood);
  const since = sinceOf(a, mood);
  const acct = accountText(a);
  const label = statusLabel(a, mood);
  return (
    <div className={`lr m-${mood}${selected ? " sel" : ""}${first ? " root" : ""}${dying !== undefined ? " dying" : ""}`}
      role="treeitem" aria-level={depth + 1} aria-selected={selected} aria-expanded={hasKids ? open : undefined}
      data-aid={a.id} style={{ ["--depth" as string]: depth, ["--kd" as string]: `${dying ?? 0}ms` }}>
      {/* 行全体を押せる。中身は1つのボタンにし、開け閉めとボタンの列は外に置く（ボタンの入れ子を作らない） */}
      <button type="button" className="lr-main" onClick={() => onSelect(a)} onContextMenu={(e) => { e.preventDefault(); onFocus(a); }}
        title={`${a.name}\n${label}${now ? `: ${now}` : ""}\n${task}${acct ? `\nアカウント: ${acct}` : ""}\nクリックでチャット・右クリックでターミナル`}>
        <span className="lr-av"><Avatar pick={a.avatar} seed={a.id} mood={mood} role={roleOf(depth)} size={24} dead={dying !== undefined} /></span>
        <i className={`dot st-${mood}`} aria-hidden />
        <span className="lr-name">{a.name}</span>
        <span className="lr-task">{line(mood, task, now)}</span>
        {/* 畳んだときだけ、配下の数を出す。親自身の様子（右の列）とは分けて書く。列の位置がずれないよう、空でも置く */}
        <span className="lr-sub" title={sub ? `配下 ${sub.total}人（作業中 ${sub.working}人、あなたの番 ${sub.needs}人）` : undefined}>
          {sub && <>
            {sub.needs > 0 && <span className="lr-sub-needs">あなたの番 {sub.needs}</span>}
            {sub.working > 0 && <span className="lr-sub-work">作業中 {sub.working}</span>}
            <span>配下 {sub.total}</span>
          </>}
        </span>
        <span className={`lr-state st-${mood}`}>{label}</span>
        <span className="lr-time" title={since?.what}>{since ? <Since at={since.at} /> : null}</span>
      </button>
      {hasKids ? (
        <button type="button" className="lr-fold" onClick={() => onToggle(a.id)}
          aria-label={open ? `${a.name}の配下を畳む` : `${a.name}の配下を開く`} title={open ? "配下を畳む" : "配下を開く"}>
          {open ? <ChevronDown size={ICON.sm} strokeWidth={STROKE} aria-hidden /> : <ChevronRight size={ICON.sm} strokeWidth={STROKE} aria-hidden />}
        </button>
      ) : null}
      {letter && <img className="lr-letter" src={LETTER_IMG} alt="お手紙が届いた" title="お手紙が届いた" />}
      {dying === undefined && <CardActions agent={a} place="row" />}
    </div>
  );
}, sameRow);
