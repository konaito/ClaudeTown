// PR #88（#83）: 計画の見直しを頼んだ後の再確認で、承認の欄に前の（もう答えた）計画が出た。
// 新しい ExitPlanMode の道具の行を読むまで、会話の最後の計画は前の計画のままだった
// 性質: 承認の欄の補いに使う計画は、答えていない計画（結果が付いていない ExitPlanMode）だけで、答えた計画は決して出さない。
// 最後の計画がまだ答えていないものなら、その本文を出す
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import * as ans from "../approval/answers";

type It = { role: string; id?: string | null; plan?: string; result?: unknown; text?: string };
const openPlan: (items: It[]) => string | null = ans.openPlan;

// 計画の道具の行と、その答え方（未回答、行に result が付いた、後ろに result の行が来た）。間に別の発言や道具を挟む
const step = fc.record({
  plan: fc.string({ minLength: 1, maxLength: 20 }).map((s) => `計画 ${s}`),
  answer: fc.constantFrom("open", "inline", "row"),
  noise: fc.array(fc.constantFrom<It>({ role: "assistant", text: "はい" }, { role: "user", text: "直して" }, { role: "tool", id: "t-bash" }), { maxLength: 2 }),
});

describe("PR #88 前の計画を承認の欄に出さない", () => {
  test("PR#88 答えた計画は出さず、最後の計画が未回答ならそれを出す", () => {
    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 5 }), (steps) => {
        const items: It[] = [];
        steps.forEach((s, i) => {
          const id = `plan-${i}`;
          items.push(s.answer === "inline" ? { role: "tool", id, plan: s.plan, result: "ok" } : { role: "tool", id, plan: s.plan });
          items.push(...s.noise);
          if (s.answer === "row") items.push({ role: "result", id, text: "User rejected" });
        });
        const got = openPlan(items);
        const last = steps.length - 1;
        // 答えた計画の本文は出さない（同じ本文の未回答の計画があればそれと区別できないので、本文が重ならない場合だけ見る）
        steps.forEach((s, i) => {
          const dup = steps.some((t, j) => j !== i && t.plan === s.plan && t.answer === "open");
          if (s.answer !== "open" && !dup) expect(got).not.toBe(s.plan);
        });
        if (steps[last].answer === "open") expect(got).toBe(steps[last].plan);
      }),
    );
  });
});
