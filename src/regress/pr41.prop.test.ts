// PR #41: ポケモンスキンで、親が1段目（進化前）、孫が3段目（最終進化）になっていた。親ほど進化した姿で描くのが本人の意図
// 性質: どの世帯の根の id でも、親・子・孫は同じ系統から選ばれ、系統の中の進化の段は 孫 < 子 < 親 の順になる
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { lineOf, pokemonOf } from "../kid/pokemon";

// 根の id は UUID の形と、任意の文字列の両方
const rootId = fc.oneof(fc.uuid(), fc.string({ minLength: 1, maxLength: 40 }));

describe("PR #41 ポケモンスキンの進化の順", () => {
  test("PR#41 親・子・孫は同じ系統で、親ほど進化した段にいる", () => {
    fc.assert(
      fc.property(rootId, (root) => {
        const { ids } = lineOf(root);
        const stage = (role: "parent" | "child" | "grandchild") => ids.indexOf(pokemonOf(root, role).id);
        const [p, c, g] = [stage("parent"), stage("child"), stage("grandchild")];
        // 3人とも同じ系統にいる
        expect(Math.min(p, c, g)).toBeGreaterThanOrEqual(0);
        // 親が一番進化していて、孫が一番進化していない
        expect(g).toBeLessThan(c);
        expect(c).toBeLessThan(p);
      }),
    );
  });
});
