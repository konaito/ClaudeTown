import { memo, useContext, useMemo } from "react";
import { Activity, CircleCheck, Hand, Moon, type LucideIcon } from "lucide-react";
import { type Agent, accountText, moodOf, nowOf, statusLabel, taskOf } from "../model";
import { Avatar, roleOf } from "../kid/Avatar";
import { CardActions } from "../card/CardActions";
import { KillCtx, LetterCtx } from "../contexts";
import { LETTER_IMG } from "../useLetterMarks";
import { Since } from "../Since";
import { ICON, STROKE } from "../icons";
import { sinceOf } from "./rows";
import { COLUMNS, type ColumnId, type Item, columnsOf } from "./columns";
import { useScrollMemory } from "./scrollMemory";
import "./kanban.css";

/** 列の見出しのアイコン（lucide、ISC）。あなたの番はお便りの承認待ちと同じ手 */
const COLUMN_ICON: Record<ColumnId, LucideIcon> = { needs: Hand, working: Activity, done: CircleCheck, idle: Moon };

/**
 * Kanban のビュー（#343）。町の全員を、いまの様子ごとの列に分けて並べる。様子が変わると、その人は自動で列を移る。
 * 手で列を移す操作は無い（様子を観る画面で、タスクを動かす画面ではない）。カードを押すとチャット、右クリックで端末
 */
export function KanbanView({ tree, selected, onSelect, onFocus }: {
  tree: Parameters<typeof columnsOf>[0]; selected: string | null; onSelect: (a: Agent) => void; onFocus: (a: Agent) => void;
}) {
  const cols = useMemo(() => columnsOf(tree), [tree]);
  const remember = useScrollMemory("kanban");
  return (
    <div className="kb" ref={remember}>
      {COLUMNS.map((c) => <Column key={c.id} id={c.id} label={c.label} items={cols[c.id]} selected={selected} onSelect={onSelect} onFocus={onFocus} />)}
    </div>
  );
}

function Column({ id, label, items, selected, onSelect, onFocus }: {
  id: ColumnId; label: string; items: Item[]; selected: string | null; onSelect: (a: Agent) => void; onFocus: (a: Agent) => void;
}) {
  const I = COLUMN_ICON[id];
  const remember = useScrollMemory(`kanban:${id}`);
  const { dying } = useContext(KillCtx);
  const letters = useContext(LetterCtx);
  return (
    <section className={`kb-col kb-${id}`} aria-label={`${label} ${items.length}人`}>
      <header className="kb-head">
        <I size={ICON.sm} strokeWidth={STROKE} aria-hidden />
        <span className="kb-name">{label}</span>
        <span className="kb-count">{items.length}</span>
      </header>
      <div className="kb-body" ref={remember}>
        {/* 空の列も残す。あなたの番が 0 人なのは、いまは人の番が無いという知らせ */}
        {items.length === 0 && <p className="kb-empty">いない</p>}
        {items.map((it) => (
          <KanbanCard key={it.agent.id} item={it} selected={selected === it.agent.id} dying={dying.get(it.agent.id)} letter={letters.has(it.agent.id)}
            onSelect={onSelect} onFocus={onFocus} />
        ))}
      </div>
    </section>
  );
}

type CardProps = { item: Item; selected: boolean; dying: number | undefined; letter: boolean; onSelect: (a: Agent) => void; onFocus: (a: Agent) => void };

/** 人も世帯と親の名前も同じなら描き直さない。item は columnsOf が毎回作り直すので、中身で比べる */
const sameCard = (a: CardProps, b: CardProps) => a.item.agent === b.item.agent && a.item.depth === b.item.depth && a.item.house === b.item.house
  && a.item.parent === b.item.parent && a.selected === b.selected && a.dying === b.dying && a.letter === b.letter
  && a.onSelect === b.onSelect && a.onFocus === b.onFocus;

/**
 * 1人のカード。薄い線、小さい角丸、影なし（企画書の 7.4）。名前、作業の題、人の番なら理由、世帯と親、時刻を出す
 */
const KanbanCard = memo(function KanbanCard({ item, selected, dying, letter, onSelect, onFocus }: CardProps) {
  const { agent: a, depth, house, parent } = item;
  const mood = moodOf(a);
  const task = taskOf(a, mood);
  const now = nowOf(a, mood);
  const since = sinceOf(a, mood);
  const acct = accountText(a);
  const label = statusLabel(a, mood);
  const needs = mood === "approval" || mood === "reply";
  return (
    <div className={`kc m-${mood}${selected ? " sel" : ""}${dying !== undefined ? " dying" : ""}`} data-aid={a.id}
      style={{ ["--kd" as string]: `${dying ?? 0}ms` }}>
      <button type="button" className="kc-main" onClick={() => onSelect(a)} onContextMenu={(e) => { e.preventDefault(); onFocus(a); }}
        title={`${a.name}\n${label}${now ? `: ${now}` : ""}\n${task}${acct ? `\nアカウント: ${acct}` : ""}\nクリックでチャット・右クリックでターミナル`}>
        <span className="kc-top">
          <span className="kc-av"><Avatar pick={a.avatar} seed={a.id} mood={mood} role={roleOf(depth)} size={32} dead={dying !== undefined} /></span>
          <span className="kc-name">{a.name}</span>
          {/* あなたの番の列には承認待ちと返事待ちが混ざるので、どちらかを札で分ける */}
          {needs && <span className={`kc-state st-${mood}`}>{label}</span>}
          <span className="kc-time" title={since?.what}>{since ? <Since at={since.at} /> : null}</span>
        </span>
        <span className="kc-task">{task}</span>
        {/* 人の番なら、何を待っているか（hook が書いた承認する道具か、返事の1行目）を出す。作業中ならいま使っている道具 */}
        {(needs || mood === "working") && now && <span className={`kc-why st-${mood}`}>{now}</span>}
        <span className="kc-house">{parent ? `${house} › ${parent}の子` : `${house}の親`}{a.booting ? " · 起動中" : ""}</span>
      </button>
      {letter && <img className="kc-letter" src={LETTER_IMG} alt="お手紙が届いた" title="お手紙が届いた" />}
      {dying === undefined && <CardActions agent={a} place="row" />}
    </div>
  );
}, sameCard);
