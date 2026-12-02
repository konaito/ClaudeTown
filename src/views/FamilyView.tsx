import { useCallback } from "react";
import { Stage } from "../canvas/Stage";
import { FamilyCanvas, Group, layoutOf } from "../canvas/FamilyCanvas";
import { groupSizeOf } from "../layout/params";
import { type Agent, NEEDS_YOU, moodOf } from "../model";
import { useScrollMemory } from "./scrollMemory";

type Family = { root: Agent; all: Agent[] };

/**
 * Family のビュー（#343）。#343 より前の中央のペインの町を、そのまま切り出したもの。Stage、Group、FamilyCanvas には手を入れていない。
 * スクロール位置だけを覚える（Stage のスクロールの容れ物は .stage）
 */
export function FamilyView({ families, zoom, selected, onSelect, onFocus, onBlank }: {
  families: Family[]; zoom: number | "fit"; selected: string | null;
  onSelect: (a: Agent) => void; onFocus: (a: Agent) => void; onBlank: () => void;
}) {
  const remember = useScrollMemory("family");
  // 包みは display: contents にして、.left の flex の並びを #343 の前と同じにする
  const wrap = useCallback((el: HTMLDivElement | null) => remember(el?.querySelector<HTMLElement>(".stage") ?? null), [remember]);
  return (
    <div className="view-family" style={{ display: "contents" }} ref={wrap}>
      <Stage zoom={zoom} onBlank={onBlank} items={families.map((f) => {
        const r = layoutOf(f.all);
        const size = groupSizeOf(r.metrics);
        return {
          id: f.root.id, ...size,
          node: (
            <Group root={f.root} count={f.all.length} size={size}
              hasNeeds={f.all.some((a) => NEEDS_YOU.includes(moodOf(a)))}>
              <FamilyCanvas all={f.all} result={r} selected={selected} onSelect={onSelect} onFocus={onFocus} />
            </Group>
          ),
        };
      })} />
    </div>
  );
}
