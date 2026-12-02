import { describe, expect, test } from "bun:test";
import { type Agent, buildTree, moodOf } from "../model";
import { COLUMNS, columnsOf } from "./columns";

let t = 0;
const ag = (id: string, parent: string | null, state: Agent["state"] = "idle", extra: Partial<Agent> = {}): Agent =>
  ({ id, name: id, kind: "terminal", state, cwd: `/x/${id}`, canSend: true, parent, startedAt: ++t, ...extra });

describe("columnsOf", () => {
  test("5つの様子が、それぞれ1つの列に入る", () => {
    const moods = COLUMNS.flatMap((c) => c.moods).sort();
    expect(moods).toEqual(["approval", "done", "idle", "reply", "working"]);
  });
  test("親が待機で子が作業中なら、別の列に入る。世帯と親の名前を持つ", () => {
    const tr = buildTree([ag("r", null), ag("c", "r", "running"), ag("g", "c", "waiting_permission")]);
    const c = columnsOf(tr);
    expect(c.idle.map((i) => i.agent.id)).toEqual(["r"]);
    expect(c.working.map((i) => [i.agent.id, i.depth, i.house, i.parent])).toEqual([["c", 1, "r", "r"]]);
    expect(c.needs.map((i) => [i.agent.id, i.depth, i.parent])).toEqual([["g", 2, "c"]]);
  });
  test("返事待ち、完了、起動中の分け方は moodOf のまま", () => {
    const reply = ag("a", null, "idle", { report: { phase: "needs_you" } });
    const done = ag("b", null, "idle", { closeCheck: { status: "ok" } });
    const boot = ag("d", null, "idle", { booting: true });
    const c = columnsOf(buildTree([reply, done, boot]));
    expect(moodOf(reply)).toBe("reply");
    expect(c.needs.map((i) => i.agent.id)).toEqual(["a"]);
    expect(c.done.map((i) => i.agent.id)).toEqual(["b"]);
    expect(c.idle.map((i) => i.agent.id)).toEqual(["d"]);
  });
  test("あなたの番は待ち始めが古い順、ほかは木の順", () => {
    const tr = buildTree([
      ag("r1", null, "waiting_permission", { report: { updated_at: 300 } }),
      ag("r2", null, "waiting_permission", { report: { updated_at: 100 } }),
      ag("k", "r1", "running"), ag("r3", null, "running"),
    ]);
    const c = columnsOf(tr);
    expect(c.needs.map((i) => i.agent.id)).toEqual(["r2", "r1"]);
    expect(c.working.map((i) => i.agent.id)).toEqual(["k", "r3"]);
  });
});
