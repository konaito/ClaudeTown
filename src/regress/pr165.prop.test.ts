// PR #165: 世帯の枠の余白が、家族の枠（framePad 18）と世帯の枠（padX 18）の2層に重なっていた。
// 線は 1.5px で、Chromium は 1px に丸めて描くので、外寸の計算と描いた枠が 1px ずれた
// 性質: どの中身の幅でも、外寸から中身の幅を引いた左右の余りは、左右で同じ整数 px の線と余白で、余白は 4px グリッドに乗る
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { LAYOUT, groupSizeOf } from "../layout/params";

describe("PR #165 世帯の枠の余白", () => {
  test("PR#165 枠の左右の余りは整数 px の線と 4px グリッドの余白", () => {
    // 中身の幅は整数 px（小数だと外寸の切り上げで余りが割れる）。最小の幅（直す前と直した直後の minW 240）より広い世帯
    fc.assert(
      fc.property(fc.integer({ min: 240, max: 3000 }), fc.integer({ min: 40, max: 2000 }), (w, h) => {
        const side = (groupSizeOf({ width: w, height: h }).w - w) / 2;
        const border = LAYOUT.group.border;
        expect(Number.isInteger(border)).toBe(true);
        expect(Number.isInteger(side)).toBe(true);
        expect((side - border) % 4).toBe(0);
      }),
    );
  });
});
