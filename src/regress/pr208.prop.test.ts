// PR #208（#180）: 承認の画面を理由なしの No か Esc で閉じると、hook に何も届かず、状態ファイルが needs_you のまま残り、
// 「返事待ち」が消えなかった
// 性質: アプリの端末の行（kind terminal）で、承認の並び（pending_count が1件以上）を持つ needs_you の報告の後に
// セッションの status が動いていれば（lastActivityAt > updated_at）、承認待ちでも作業中でもないとき moodOf は返事待ちにしない。
// Stop の問いかけ（並びが空）の needs_you は、status が後で動いても返事待ちのまま
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { moodOf, type Agent } from "../model";

const base = (over: Partial<Agent>): Agent =>
  ({ id: "a1b2c3d4-0000-4000-8000-000000000001", name: "x", kind: "terminal", state: "idle", cwd: "/tmp/x", canSend: true, parent: null, ...over }) as Agent;

// 報告を書いた時刻と、その後に status が動いた時刻（ミリ秒、同じ時刻は含めない）
const times = fc.tuple(fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }), fc.integer({ min: 1, max: 86_400_000 }));

describe("PR #208 承認を断って閉じた後の返事待ち", () => {
  test("PR#208 並びのある needs_you の後に status が動いたら返事待ちにしない", () => {
    fc.assert(
      fc.property(times, fc.integer({ min: 1, max: 5 }), fc.constantFrom<"ok" | undefined>(undefined, "ok"), ([at, d], n, cc) => {
        const a = base({
          lastActivityAt: at + d,
          report: { phase: "needs_you", pending_count: n, updated_at: at, needs: "承認待ち: コマンド" },
          closeCheck: cc ? ({ status: cc } as Agent["closeCheck"]) : undefined,
        });
        expect(moodOf(a)).not.toBe("reply");
      }),
    );
  });

  test("PR#208 Stop の問いかけ（並びが空）は status が動いても返事待ちのまま", () => {
    fc.assert(
      fc.property(times, fc.constantFrom(0, undefined), ([at, d], n) => {
        const a = base({ lastActivityAt: at + d, report: { phase: "needs_you", pending_count: n, updated_at: at, needs: "どっちにする？" } });
        expect(moodOf(a)).toBe("reply");
      }),
    );
  });
});
