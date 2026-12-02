// Linear と Kanban のビューが使う、町の一覧の並べ方（#343）。純関数なので src/views/rows.test.ts で確かめる。
// 並びは buildTree と同じ（世帯は根の開始時刻の順、子は開始時刻の順）。様子が変わっても並べ替えない。
import { type Agent, type Mood, NEEDS_YOU, moodOf } from "../model";

type Tree = { families: { root: Agent; all: Agent[] }[]; childrenOf: Map<string, Agent[]> };

/** 折りたたんだ行に出す、配下（子孫）の数。親自身は数えない */
export type Sub = { total: number; working: number; needs: number };

export type Row = { agent: Agent; depth: number; hasKids: boolean; first: boolean; sub: Sub | null };

/** 配下（子孫）の人数、作業中の人数、人の番（承認待ちと返事待ち）の人数 */
export function subOf(a: Agent, childrenOf: Map<string, Agent[]>): Sub {
  const s: Sub = { total: 0, working: 0, needs: 0 };
  const walk = (x: Agent) => {
    for (const k of childrenOf.get(x.id) ?? []) {
      const m = moodOf(k);
      s.total++;
      if (m === "working") s.working++;
      if (NEEDS_YOU.includes(m)) s.needs++;
      walk(k);
    }
  };
  walk(a);
  return s;
}

/**
 * 木を上から順に1行ずつにする。深さに上限は無い。折りたたんだ人の子孫は出さず、その人の行に配下の数（sub）を付ける。
 * first は世帯の根の行（世帯の間に区切りを入れる）
 */
export function flatRows(tree: Tree, collapsed: ReadonlySet<string>): Row[] {
  const out: Row[] = [];
  const walk = (a: Agent, depth: number) => {
    const kids = tree.childrenOf.get(a.id) ?? [];
    const shut = kids.length > 0 && collapsed.has(a.id);
    out.push({ agent: a, depth, hasKids: kids.length > 0, first: depth === 0, sub: shut ? subOf(a, tree.childrenOf) : null });
    if (!shut) for (const k of kids) walk(k, depth + 1);
  };
  for (const f of tree.families) walk(f.root, 0);
  return out;
}

/**
 * 右に出す時刻。作業中ならこのターンを始めた時刻、それ以外は待ち始め（hook の最後の更新、無ければ最後の動き、開始時刻）。
 * 何の時刻かは title に出す
 */
export function sinceOf(a: Agent, mood: Mood): { at: number; what: string } | null {
  if (mood === "working" && a.report?.turn_started_at) return { at: a.report.turn_started_at, what: "このターンを始めてから" };
  const at = a.report?.updated_at ?? a.lastActivityAt ?? a.startedAt;
  return at ? { at, what: "最後に動いてから" } : null;
}
