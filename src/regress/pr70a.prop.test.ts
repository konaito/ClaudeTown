// PR #70（#69）の conv.ts の件: 子が作業中に続けて送った文のうち、1通目が会話で形を変えて（<pasted_content> の包み、[Image #1] など）
// 突き合わせられず、1通目の仮の吹き出しが消えないまま、後から送った2通目より下に残った
// 性質: 送った順に並んだ仮の項目のうち、どれかが会話に出たら、それより前に送った仮の項目は1つも残らない。
// 会話に出たどれよりも後に送った仮の項目は、1つも消えない（残るのは送った順の末尾の続き）
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import * as c from "../conv";
import type { ConvItem } from "../model";

type PendingItem = ConvItem & { after: number };
const settlePending: (items: ConvItem[], pending: PendingItem[]) => PendingItem[] = c.settlePending;

// 送った文（互いに違う）と、それぞれが会話にそのまま出たか（false は形が変わって突き合わせられない、または未着）
const sends = fc.uniqueArray(fc.string({ minLength: 1, maxLength: 12 }).map((s) => `文${s.replace(/\s/g, "")}`), { minLength: 1, maxLength: 6 }).chain((texts) =>
  fc.tuple(fc.constant(texts), fc.array(fc.boolean(), { minLength: texts.length, maxLength: texts.length }), fc.nat({ max: 20 })),
);

describe("PR #70 先に送った文が後に出る", () => {
  test("PR#70a 会話に出た仮の項目より前に送った仮の項目は残らず、後に送った分は消えない", () => {
    fc.assert(
      fc.property(sends, ([texts, shown, after]) => {
        const pending: PendingItem[] = texts.map((text) => ({ role: "user", text, pending: true, after }));
        // 会話: 送り始める前の最後の発言、そのあと CLI は届いた順に取り込む。そのまま出た文だけが user として並ぶ
        const items: ConvItem[] = [{ role: "assistant", text: "前", n: after }];
        let n = after;
        texts.forEach((text, i) => {
          if (shown[i]) items.push({ role: "user", text, n: ++n });
          items.push({ role: "assistant", text: `返事${i}`, n: ++n });
        });
        const last = shown.lastIndexOf(true);
        const rest = settlePending(items, pending).map((x) => x.text);
        expect(rest).toEqual(texts.slice(last + 1));
      }),
    );
  });
});
