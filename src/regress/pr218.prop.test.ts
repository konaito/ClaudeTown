// PR #218（#215）: 入力欄の文が改行で始まり、カーソルが先頭にあるとき、Ctrl+A と Ctrl+U が次の行に効いた
// 性質: どの文のどの位置でも、Ctrl+A の行き先はカーソルより後ろにならず、行き先とカーソルの間に改行を挟まない。
// Ctrl+U はカーソルの位置で終わり、同じ行のカーソルより前か、行頭にいるときは直前の改行1つだけを消す
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { killToStart, toLineStart } from "../composer/edit";

// 改行を多めに混ぜた文と、その中のカーソル位置
const textAndCaret = fc
  .array(fc.oneof(fc.constant("\n"), fc.constantFrom("a", "あ", " ", "😀")), { maxLength: 30 })
  .map((cs) => cs.join(""))
  .chain((text) => fc.tuple(fc.constant(text), fc.nat({ max: text.length })));

describe("PR #218 行頭への移動と行頭までの削除", () => {
  test("Ctrl+A はカーソルより後ろへ行かず、同じ行の頭で止まる", () => {
    fc.assert(
      fc.property(textAndCaret, ([text, i]) => {
        const to = toLineStart({ text, start: i, end: i });
        expect(to).toBeLessThanOrEqual(i);
        expect(text.slice(to, i)).not.toContain("\n");
        expect(to === 0 || text[to - 1] === "\n").toBe(true);
      }),
    );
  });

  test("Ctrl+U はカーソルより前の同じ行か、直前の改行1つだけを消す", () => {
    fc.assert(
      fc.property(textAndCaret, ([text, i]) => {
        const e = killToStart({ text, start: i, end: i });
        if (!e) return;
        expect(e.to).toBe(i);
        expect(e.from).toBeLessThan(e.to);
        const killed = text.slice(e.from, e.to);
        if (killed.includes("\n")) expect(killed).toBe("\n");
      }),
    );
  });
});
