// PR #38（#36）: 同じディレクトリで立てたセッションは同じ名前になり、入力欄の「送信先」が名前だけで、どの人に送るのか見分けられなかった
// 性質: id の先頭8字が互いに違う町なら、町の全員の送信先の表示は互いに違う。名前が町で1人だけの人は名前だけを出す
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import * as m from "../model";
import type { Agent } from "../model";

const targetLabel = m.targetLabel;

const hex8 = fc.stringMatching(/^[0-9a-f]{8}$/);
// 名前は少ない候補から選び、同じ名前を多く作る（同じディレクトリで立てたセッション）
const town = fc
  .uniqueArray(fc.tuple(hex8, fc.constantFrom("family-computing", "meta", "lifeos", "あ")), { minLength: 1, maxLength: 8, selector: ([h]) => h })
  .map((xs) => xs.map(([h, name], i) => ({ id: `${h}-0000-4000-8000-${String(i).padStart(12, "0")}`, name, kind: "terminal", state: "idle", cwd: `/w/${name}`, canSend: true, parent: null }) as Agent));

describe("PR #38 送信先の表示", () => {
  test("PR#38 町の全員の送信先の表示は互いに違う", () => {
    fc.assert(
      fc.property(town, (t) => {
        const labels = t.map((a) => targetLabel(a, t));
        expect(new Set(labels).size).toBe(t.length);
      }),
    );
  });

  test("PR#38 名前が町で1人だけなら名前だけを出す", () => {
    fc.assert(
      fc.property(town, (t) => {
        for (const a of t) if (t.filter((b) => b.name === a.name).length === 1) expect(targetLabel(a, t)).toBe(a.name);
      }),
    );
  });
});
