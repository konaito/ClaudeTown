// PR #143（#55）: -p の子（kind node）の会話には、送った文の user が出ない。仮の吹き出しの「届けた・まだ読まれていない」の印が
// 返事が来ても外れず、ずっと残った
// 性質: 送った文の user が会話に出ない子で、送り始めた後に assistant の返事が出たら、その仮の項目の印は外れる。
// 項目そのものは消えず（送った文は残す）、返事がまだ無い項目の印は外れない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import * as c from "../conv";
import type { ConvItem } from "../model";

type PendingItem = ConvItem & { after: number };
// 送った文の user が出ない子のときの、仮の項目の消し込み（src/panel/useConversation.ts の echoesUser が false の分）
const settleNoEcho = (items: ConvItem[], p: PendingItem[]): PendingItem[] => c.answerPending(items, c.settlePending(items, p));

// 送った文と、送り始めたときに持っていた最後の番号。会話は assistant と result だけ（user は出ない）
const scene = fc.record({
  sends: fc.array(fc.record({ text: fc.string({ minLength: 1, maxLength: 10 }).map((s) => `文${s}`), after: fc.nat({ max: 10 }) }), { minLength: 1, maxLength: 4 }),
  replies: fc.array(fc.record({ n: fc.nat({ max: 14 }), role: fc.constantFrom<"assistant" | "result">("assistant", "result") }), { maxLength: 6 }),
});

describe("PR #143 -p の子へ送った文の仮の印", () => {
  test("PR#143 送った後に返事が出たら印が外れ、項目は残る", () => {
    fc.assert(
      fc.property(scene, ({ sends, replies }) => {
        const pending: PendingItem[] = sends.map((s) => ({ role: "user", text: s.text, pending: true, after: s.after }));
        const items: ConvItem[] = replies.map((r) => ({ role: r.role, text: "返事", n: r.n }));
        const out = settleNoEcho(items, pending);
        expect(out.map((x) => x.text)).toEqual(pending.map((x) => x.text));
        out.forEach((x, i) => {
          const answered = items.some((y) => y.role === "assistant" && (y.n ?? -1) > pending[i].after);
          expect(!!x.pending).toBe(!answered);
        });
      }),
    );
  });
});
