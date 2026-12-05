// PR #264（#257）: @ の候補で空白を含むパスを選ぶと、@a b.txt の形で差し込んでいた。CLI はこれを a と読む。
// また、@"a b の中にカーソルがあっても補完の語として読めず、候補が出なかった
// 性質1: @"<空白を含むパス> の中にカーソルがあれば、" の中身をそのまま補完の語として読み、閉じる " までを置き換える範囲にする
// 性質2: 空白を含むパスを選んだ後の文を CLI の読み方（@"..." か、@ から空白まで）で読み戻すと、選んだパスそのものになる
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { acceptFile, tokenAt, type Token } from "../composer/edit";

const seg = fc.string({ unit: fc.constantFrom("a", "b", "あ", ".", "_", "-", "1"), minLength: 1, maxLength: 6 });
// 空白を1つ以上含むパス。" と改行は含まない。末尾が / ならフォルダ
const spacedPath = fc
  .tuple(fc.array(fc.tuple(seg, fc.constantFrom(" ", "/", " ", "  ")), { minLength: 1, maxLength: 3 }), seg, fc.boolean())
  .map(([parts, last, dir]) => parts.map(([s, sep]) => s + sep).join("") + last + (dir ? "/" : ""))
  .filter((p) => /\s/.test(p));
// @ の前の文。空か、空白で終わる
const head = fc.oneof(fc.constant(""), fc.string({ unit: fc.constantFrom("x", "あ", " ", "\n", "@", "/"), maxLength: 8 }).map((s) => s + " "));
const rest = fc.oneof(fc.constant(""), fc.string({ unit: fc.constantFrom("y", "い", "@"), maxLength: 6 }).map((s) => " " + s));

// CLI の読み方: @ の直後が " なら次の " まで、そうでなければ次の空白まで
function cliPathAt(text: string, at: number): string {
  if (text[at + 1] === '"') return text.slice(at + 2, text.indexOf('"', at + 2));
  return /^\S*/.exec(text.slice(at + 1))![0];
}

describe("PR #264 @ の候補で空白を含むパスを @\"...\" で扱う", () => {
  test("PR#264 @\"...\" の中のカーソルは、\" の中身を補完の語にし、閉じる \" までを置き換える", () => {
    fc.assert(
      fc.property(head, spacedPath, fc.boolean(), rest, (h, typed, closed, r) => {
        const text = `${h}@"${typed}${closed ? `"${r}` : ""}`;
        const caret = h.length + 2 + typed.length;
        const t = tokenAt({ text, start: caret, end: caret });
        expect(t?.kind).toBe("file");
        expect(t?.query).toBe(typed);
        expect(t?.from).toBe(h.length);
        expect(text.slice(t!.from, t!.to)).toBe(`@"${typed}${closed ? '"' : ""}`);
      }),
    );
  });

  test("PR#264 空白を含むパスを選んだ後の文を CLI の読み方で読み戻すと、選んだパスになる", () => {
    const q = fc.string({ unit: fc.constantFrom("a", "b", "あ"), maxLength: 3 });
    fc.assert(
      fc.property(head, q, rest, spacedPath, (h, query, r, f) => {
        const text = `${h}@${query}${r}`;
        const caret = h.length + 1 + query.length;
        const t = tokenAt({ text, start: caret, end: caret }) as Token;
        expect(t?.kind).toBe("file");
        const next = acceptFile(text, t, f);
        expect(cliPathAt(next.text, h.length)).toBe(f);
        // 前の文と後ろの文は残る
        expect(next.text.startsWith(h)).toBe(true);
        expect(next.text.trimEnd().endsWith(r.trim())).toBe(true);
      }),
    );
  });
});
