// PR #33: 世帯の配置で、前に選んだ弧の候補（prevArcIndex）を世帯ごとに引き継いでいた。
// 子が増えるのを見ていた町と、後から開いた町で、同じ顔ぶれの世帯の形が違った
// 性質: 同じ顔ぶれなら、1人ずつ増えるのを見て、前の結果の候補を渡し続けても、最後の配置は何も渡さずに一度で並べた配置と同じ
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { layoutFamily, type LNode, type LayoutOptions } from "../layout/layout";
import { boxOf } from "../layout/params";

// 根と、後から生まれる子孫。親は自分より前に生まれた誰か（根に多めに寄せ、子が9人以上の弧の計算の世帯も出す）
const familyArb = fc.integer({ min: 2, max: 16 }).chain((n) =>
  fc.tuple(
    fc.tuple(...Array.from({ length: n - 1 }, (_, k) => fc.oneof({ weight: 3, arbitrary: fc.constant(0) }, { weight: 1, arbitrary: fc.nat({ max: k }) }))),
    fc.array(fc.constantFrom("meta", "a", "長い名前のセッション", "worker-1"), { minLength: n, maxLength: n }),
  ),
).map(([parents, names]) => {
  const depth = [0];
  parents.forEach((p) => depth.push(depth[p] + 1));
  return names.map((name, i): LNode => {
    const b = boxOf(depth[i], name);
    return { id: `n${i}`, parent: i === 0 ? null : `n${parents[i - 1]}`, order: i, w: b.w, h: b.h };
  });
});

const shape = (r: ReturnType<typeof layoutFamily>) => r.nodes.map((p) => [p.id, Math.round(p.x), Math.round(p.y)]).sort();

describe("PR #33 同じ世帯の配置を町ごとにそろえる", () => {
  test("PR#33 1人ずつ増えるのを見て前の候補を渡し続けても、一度で並べた配置と同じ", () => {
    fc.assert(
      fc.property(familyArb, (fam) => {
        // 増えるのを見ていた町。直す前の App.tsx は、前の結果の arcIndex を次の呼び出しの prevArcIndex に渡していた
        let prev: number | undefined;
        let watched: ReturnType<typeof layoutFamily> | null = null;
        for (let k = 1; k <= fam.length; k++) {
          // 今の LayoutOptions に prevArcIndex は無い。渡しても配置が変わらないことを見る
          watched = layoutFamily(fam.slice(0, k), { prevArcIndex: prev } as LayoutOptions);
          prev = watched.arcIndex;
        }
        // 後から開いた町
        const fresh = layoutFamily(fam);
        expect(shape(watched!)).toEqual(shape(fresh));
      }),
      { numRuns: 60 },
    );
  }, 60000);
});
