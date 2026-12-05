// PR #223（#214）: 子1〜8人の格子の世帯で、孫1人にひ孫が並ぶと、孫からひ孫への線が隣のひ孫の札を通った。
// 直すために孫までの距離だけを広げていたが、孫から見たひ孫の位置は変わらないので、上限の400回まで広げて幅が約6000px になり、valid: false で返した
// 性質: 子1〜8人のどの子の下に、孫1人とひ孫が何人ついても、配置は検査を通り、世帯は 1200px 四方に収まる
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { layoutFamily, type LNode } from "../layout/layout";
import { boxOf } from "../layout/params";

const caseArb = fc.integer({ min: 1, max: 8 }).chain((n) =>
  fc.record({
    n: fc.constant(n),
    i: fc.nat({ max: n - 1 }),
    x: fc.integer({ min: 1, max: 10 }),
    name: fc.constantFrom("meta", "a", "worker-1", "長い名前のセッション"),
  }),
);

function family({ n, i, x, name }: { n: number; i: number; x: number; name: string }): LNode[] {
  const rows: [string, string | null, number][] = [["r", null, 0]];
  for (let k = 0; k < n; k++) rows.push([`k${k}`, "r", 1]);
  rows.push(["g", `k${i}`, 2]);
  for (let j = 0; j < x; j++) rows.push([`x${j}`, "g", 3]);
  return rows.map(([id, parent, d], order) => {
    const b = boxOf(d, name);
    return { id, parent, order, w: b.w, h: b.h };
  });
}

describe("PR #223 格子の世帯のひ孫", () => {
  test("PR#223 孫1人にひ孫が並んでも、配置は検査を通り 1200px 四方に収まる", () => {
    fc.assert(
      fc.property(caseArb, (c) => {
        const r = layoutFamily(family(c));
        expect(r.valid).toBe(true);
        expect(r.metrics.width).toBeLessThan(1200);
        expect(r.metrics.height).toBeLessThan(1200);
      }),
      { numRuns: 60 },
    );
  }, 120000);
});
