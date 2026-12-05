// PR #306（#304）: / の補完で Enter を押すと、入力欄は「/名前 」、送る文は末尾の空白を落とした「/名前」になる。
// 送った後に入力欄を空にする判定が完全一致だったので入力欄が残り、もう一度 Enter で同じ文が二重に送られた
// 性質: 入力欄から送った文が、今の入力欄と末尾の空白だけ違うなら、入力欄を空にする。
// 空白でない文字を打ち足していたら空にしない。入力欄を通らない送り方（選択肢、カード）では空にしない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { clearsDraft } from "../panel/draft";

const ws = fc.array(fc.constantFrom(" ", "\t", "\n", "\r\n", "　"), { maxLength: 4 }).map((a) => a.join(""));
// 入力欄の中身。/ の補完の形（/名前 ）と、ふつうの文の両方を混ぜる
const body = fc.oneof(
  fc.stringMatching(/^\/[a-z][a-z0-9:-]{0,12}$/),
  fc.string({ unit: fc.constantFrom("a", "あ", " ", "/", "😀", "\n"), minLength: 1, maxLength: 20 }),
);
const nonWs = fc.string({ unit: fc.constantFrom("x", "い", "/", "😀"), minLength: 1, maxLength: 5 });

describe("PR #306 送った後に入力欄を空にするか", () => {
  test("PR#306 入力欄から送った文と末尾の空白だけ違う入力欄は空にする", () => {
    fc.assert(
      fc.property(body, ws, ws, (b, tailDraft, tailSent) => {
        const draft = b + tailDraft;
        // Composer は末尾の空白を落として送る。落とし方が変わっても、末尾の空白の違いだけなら空にする
        expect(clearsDraft("composer", b.trimEnd() + tailSent, draft)).toBe(true);
      }),
    );
  });

  test("PR#306 送るのを待つ間に空白でない文字を打ち足した入力欄は残す", () => {
    fc.assert(
      fc.property(body, ws, nonWs, (b, tail, extra) => {
        const sent = b.trimEnd();
        fc.pre(sent.length > 0);
        expect(clearsDraft("composer", sent, sent + tail + extra)).toBe(false);
      }),
    );
  });

  test("PR#306 選択肢とカードのボタンから送ったときは入力欄を残す", () => {
    fc.assert(
      fc.property(fc.constantFrom("choice" as const, "card" as const), body, (from, b) => {
        expect(clearsDraft(from, b, b)).toBe(false);
      }),
    );
  });
});
