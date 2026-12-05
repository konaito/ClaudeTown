import { describe, expect, test } from "bun:test";
import { modelOptions, modeOptions, planOf, routeOf } from "./control";

type A = Parameters<typeof planOf>[0];
const app = (state: A["state"]): A => ({ kind: "terminal", source: "app", state, name: "x", capabilities: { terminal: true, send: true } });

describe("planOf（いつ当てるか）", () => {
  test("アプリの端末: モデルは作業中でもすぐ替える（/model は待たされずに効く、2026-11-21 に実機で確かめた）", () => {
    expect(planOf(app("idle"), "model", "sonnet")).toEqual({ kind: "now" });
    expect(planOf(app("running"), "model", "sonnet")).toEqual({ kind: "now" });
  });
  test("アプリの端末: 作業中に選んだモードは予約し、ターンの終わりに替える", () => {
    const p = planOf(app("running"), "mode", "acceptEdits");
    expect(p.kind).toBe("wait");
    expect(p.kind === "wait" && p.when).toContain("ターンが終わったら");
    expect(planOf(app("idle"), "mode", "acceptEdits")).toEqual({ kind: "now" });
  });
  test("アプリの端末: 承認待ちに選んだものは、モデルもモードも予約する（入力が承認の画面に入るため）", () => {
    for (const what of ["model", "mode"] as const) {
      const p = planOf(app("waiting_permission"), what, "plan");
      expect(p.kind === "wait" && p.when).toContain("承認に答えたら");
    }
  });
  test("アプリの端末: dontAsk は Shift+Tab の順に無いので、届かないと出す", () => {
    const p = planOf(app("idle"), "mode", "dontAsk");
    expect(p.kind === "none" && p.why).toContain("--permission-mode dontAsk");
  });
  test("外から届ける口が無いセッションは、選べるが代わりの手を出す", () => {
    const native: A = { kind: "terminal", source: "native", state: "running", name: "x" };
    const m = planOf(native, "model", "haiku");
    expect(m.kind === "none" && m.why).toContain("/model haiku を打つ");
    const mode = planOf(native, "mode", "plan");
    expect(mode.kind === "none" && mode.why).toContain("/plan");
    const mate = planOf({ kind: "teammate", source: "native", state: "idle", name: "x" }, "model", "haiku");
    expect(mate.kind === "none" && mate.why).toContain("起動のときに決まり");
    const sub = planOf({ kind: "subagent", state: "idle", name: "x" }, "mode", "plan");
    expect(sub.kind === "none" && sub.why).toContain("sub-agent");
  });
  test("effort: アプリの端末は作業中でもすぐ替え、承認待ちは予約する（/effort のピッカーは作業中も開いた、2026-11-23）", () => {
    expect(planOf(app("running"), "effort", "high")).toEqual({ kind: "now" });
    expect(planOf(app("idle"), "effort", "low")).toEqual({ kind: "now" });
    expect(planOf(app("waiting_permission"), "effort", "max").kind).toBe("wait");
  });
  test("effort: 外のセッションには、値を付けずにピッカーで s を押す手を出す（値を付けると既定まで替わる）", () => {
    const native: A = { kind: "terminal", source: "native", state: "idle", name: "x" };
    const p = planOf(native, "effort", "xhigh");
    expect(p.kind === "none" && p.why).toContain("/effort を開き、xhigh に動かして s を押す");
    const mate = planOf({ kind: "teammate", source: "native", state: "idle", name: "x" }, "effort", "low");
    expect(mate.kind === "none" && mate.why).toContain("effort");
  });
  test("アプリの行でも端末が無ければ（capabilities.terminal が無い）口が無い", () => {
    expect(routeOf({ kind: "terminal", source: "app", capabilities: null })).toBe("none");
    expect(routeOf(app("idle"))).toBe("app");
  });
});

describe("選択肢", () => {
  test("今の値が id なら先頭に足す", () => {
    expect(modelOptions("claude-sonnet-5-5").map((m) => m.value)).toEqual(["claude-sonnet-5-5", "opus", "sonnet", "haiku"]);
    expect(modelOptions("claude-sonnet-5-5")[0].label).toBe("sonnet-5-5");
    expect(modelOptions("sonnet").map((m) => m.value)).toEqual(["opus", "sonnet", "haiku"]);
    expect(modelOptions(null).map((m) => m.value)).toEqual(["opus", "sonnet", "haiku"]);
  });
  test("知らないモードも出す", () => {
    expect(modeOptions("plan")[0].value).toBe("default");
    expect(modeOptions("newMode")[0].value).toBe("newMode");
  });
});
