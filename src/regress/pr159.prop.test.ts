// PR #159: 返事の選択肢のボタンがずれた。太字の見出し（**着手前に1つだけ決めてほしい**）をボタンにし、
// 40字を超える選択肢を黙って落として、残りだけの違う選択肢を出していた
// 性質: 問いの行のすぐ後ろに2〜5件の番号付きの選択肢が並ぶとき、choicesOf が出すのはその選択肢そのもので、
// 前にある太字の見出しを足さず、長さにかかわらず1件も落とさない（200字以内）
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { choicesOf } from "../model";

// 選択肢の文。? を含めず、印で始めない。長さは 1〜150 字（40字の境界をまたぐ）
const optText = fc
  .array(fc.constantFrom("質", "問", "に", "加", "え", "て", "承", "認", "と", "計", "画", "も", "。", "（", "）", "／", "a", "Z", " "), { minLength: 1, maxLength: 150 })
  .map((cs) => cs.join("").trim())
  .filter((s) => s.length > 0);
const options = fc.array(optText, { minLength: 2, maxLength: 5 });
// 太字の見出し。**…** の形
const bold = fc.constantFrom("**着手前に1つだけ決めてほしい**", "**やり方の案**", "**注意**");
const question = fc.constantFrom("範囲はどこまでにする？", "どっちにする?", "どれで進める？");

describe("PR #159 選択肢のずれ", () => {
  test("PR#159 問いの後ろの選択肢をそのまま出し、見出しを足さず、長い選択肢も落とさない", () => {
    fc.assert(
      fc.property(fc.array(bold, { maxLength: 2 }), fc.constantFrom("\n", "\n\n"), question, options, fc.constantFrom(".", ")", "．"), (heads, gap, q, opts, dot) => {
        const list = opts.map((o, i) => `${i + 1}${dot} ${o}`).join("\n");
        const text = `${heads.length ? heads.join("\n") + gap : ""}${q}\n${list}`;
        expect(choicesOf(text)).toEqual(opts);
      }),
    );
  });
});
