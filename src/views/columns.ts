// Kanban のビュー（#343）の列分け。純関数なので src/views/columns.test.ts で確かめる。
// 列は moodOf（src/model.ts）の5つの様子だけで決める。画面の側で新しい様子を作らない。
//   あなたの番 = approval（承認待ち）と reply（返事待ち）。model.ts の NEEDS_YOU と同じ
//   作業中 = working、完了 = done（閉じてよいかの確認が ok）、待機 = idle
// 起動中（booting）は様子ではなく札の文なので、列を作らず、その人の様子の列に入れる（ふつうは待機）。
import { type Agent, type Mood, NEEDS_YOU, moodOf } from "../model";
import { waitingSince } from "../mail";

export type ColumnId = "needs" | "working" | "done" | "idle";

/** 列の並び。人の番を一番左に置く */
export const COLUMNS: { id: ColumnId; label: string; moods: Mood[] }[] = [
  { id: "needs", label: "あなたの番", moods: NEEDS_YOU },
  { id: "working", label: "作業中", moods: ["working"] },
  { id: "done", label: "完了", moods: ["done"] },
  { id: "idle", label: "待機", moods: ["idle"] },
];

export type Item = { agent: Agent; depth: number; house: string; parent: string | null };

type Tree = { families: { root: Agent; all: Agent[] }[]; byId: Map<string, Agent>; lineage: (a: Agent) => Agent[] };

/**
 * 全員を列に分ける。列の中は木の順（世帯の順、その中は親から子）で、様子が変わっても周りの人は動かない。
 * あなたの番の列だけは、待たせている時間が長い順（待ち始めが古い順、お便りと同じ waitingSince）にする
 */
export function columnsOf(tree: Tree): Record<ColumnId, Item[]> {
  const out: Record<ColumnId, Item[]> = { needs: [], working: [], done: [], idle: [] };
  const col = new Map<Mood, ColumnId>(COLUMNS.flatMap((c) => c.moods.map((m) => [m, c.id] as [Mood, ColumnId])));
  for (const f of tree.families) {
    for (const a of f.all) {
      const line = tree.lineage(a);
      const p = a.parent ? tree.byId.get(a.parent) : undefined;
      out[col.get(moodOf(a))!].push({ agent: a, depth: line.length - 1, house: f.root.name, parent: p ? p.name : null });
    }
  }
  // sort は同じ値の順を保つので、待ち始めが同じなら木の順のまま
  out.needs.sort((x, y) => waitingSince(x.agent) - waitingSince(y.agent));
  return out;
}
