// PR #166: はい/いいえで答える最後の問いの前にある報告の箇条書き（触ってないもの、など）を、選択肢のボタンにしていた
// 性質: 問いの後ろに箇条書きが無く、問いが選ぶ言い方（どれ、どっち、どちら、どの、選ぶ）でないとき、
// 問いの前にどんな箇条書きがあっても choicesOf は選択肢を出さない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { choicesOf } from "../model";

// 箇条書きの1行の中身。? と選ぶ言い方の字（ど、選）を含めない
const word = fc
  .array(fc.constantFrom("触", "っ", "て", "な", "い", "画", "面", "の", "余", "白", "a", "b", "1", "2", " ", "、", "（", "）", "`", "#162"), { minLength: 1, maxLength: 24 })
  .map((cs) => cs.join("").trim())
  .filter((s) => s.length > 0);
const marker = fc.constantFrom("- ", "* ", "・", "1. ", "2) ", "A: ", "Ｂ．");
const bullets = fc.array(fc.tuple(marker, word), { minLength: 2, maxLength: 5 }).map((xs) => xs.map(([m, w]) => m + w));
// 報告の頭（見出しや本文）。箇条書きの印で始めない
const head = fc.constantFrom("", "**触ってないもの**", "やったこと", "結論: できた。");
// はい/いいえで答える問い。選ぶ言い方を含まない
const yesNo = fc
  .tuple(fc.constantFrom("それが終わったら", "このまま", "あとで", ""), fc.constantFrom("アプリを入れ替える", "進めていい", "マージする", "続ける"), fc.constantFrom("？", "?"))
  .map(([a, b, c]) => `${a}${a ? "、" : ""}${b}${c}`);

describe("PR #166 はい/いいえの問いの前の箇条書き", () => {
  test("PR#166 選ぶ言い方でない問いの前の箇条書きは選択肢にしない", () => {
    fc.assert(
      fc.property(head, bullets, fc.constantFrom("\n", "\n\n"), yesNo, (h, bs, gap, q) => {
        const text = `${h ? h + "\n" : ""}${bs.join("\n")}${gap}${q}`;
        expect(choicesOf(text)).toEqual([]);
      }),
    );
  });
});
