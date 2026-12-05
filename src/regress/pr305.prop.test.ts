// PR #305（#302）: 世帯の枠に最小の幅（240）があり、カード1枚の世帯は右に余りがたまって左右の余白がそろわなかった。
// また、完了のカードは上の札（taskOf）も「完了」を出し、様子の札と2回「完了」が並んで、作業の題が見えなかった
// 性質1: どの中身の幅でも、枠の左の余白と右の余白は同じ（外寸の切り上げの 1px 未満の差だけ許す）
// 性質2: 完了のカードの上の札は、待機のときと同じ（題があれば題、無ければ既定の文）。様子の札とは重ならない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { LAYOUT, groupInsetOf, groupSizeOf } from "../layout/params";
import { statusLabel, taskOf, type Agent } from "../model";

describe("PR #305 世帯の枠の左右の余白と、完了のカードの札", () => {
  test("PR#305 枠の左右の余白が同じ（カード1枚の狭い世帯も含む）", () => {
    // 中身の幅は、カード1枚（176）から、横に広い世帯まで。小数も出る（配置の外接の箱）
    const width = fc.oneof(
      fc.constantFrom(LAYOUT.card.w, LAYOUT.card.w * 2 + LAYOUT.cardMargin),
      fc.double({ min: LAYOUT.mini.minW * LAYOUT.deepScaleMin, max: 3000, noNaN: true }),
    );
    fc.assert(
      fc.property(width, fc.double({ min: 40, max: 2000, noNaN: true }), (w, h) => {
        const left = groupInsetOf().x;
        const right = groupSizeOf({ width: w, height: h }).w - left - w;
        expect(right - left).toBeGreaterThanOrEqual(0);
        expect(right - left).toBeLessThan(1);
      }),
    );
  });

  test("PR#305 完了のカードの上の札は待機のときと同じで、「完了」は様子の札だけが出す", () => {
    const text = fc.string({ unit: fc.constantFrom("a", "あ", " ", "直", "し", "た"), minLength: 1, maxLength: 12 });
    const agent = fc.record({
      id: fc.uuid(),
      parent: fc.option(fc.uuid(), { nil: null }),
      report: fc.option(
        fc.record({ asked: fc.option(text, { nil: undefined }), said: fc.option(text, { nil: undefined }), next: fc.option(text, { nil: null }) }, { requiredKeys: [] }),
        { nil: null },
      ),
    }).map((o): Agent => ({ name: "n", kind: "terminal", state: "idle", cwd: "/w", canSend: true, ...o }));
    fc.assert(
      fc.property(agent, (a) => {
        expect(taskOf(a, "done")).toBe(taskOf(a, "idle"));
        if (a.report?.asked) expect(taskOf(a, "done")).toBe(a.report.asked);
        expect(taskOf(a, "done")).not.toBe(statusLabel(a, "done"));
      }),
    );
  });
});
