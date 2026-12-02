import { describe, expect, test } from "bun:test";
import { type Agent, buildTree } from "../model";
import { flatRows, sinceOf, subOf } from "./rows";

let t = 0;
const ag = (id: string, parent: string | null, state: Agent["state"] = "idle", extra: Partial<Agent> = {}): Agent =>
  ({ id, name: id, kind: "terminal", state, cwd: `/x/${id}`, canSend: true, parent, startedAt: ++t, ...extra });

// r1 ─ c1 ─ g1 ─ h1（ひ孫まで）、r1 ─ c2、r2 は1人
const town = () => [
  ag("r1", null), ag("c1", "r1", "running"), ag("g1", "c1", "waiting_permission"), ag("h1", "g1", "running"),
  ag("c2", "r1", "idle", { report: { phase: "needs_you" } }), ag("r2", null),
];

describe("flatRows", () => {
  test("木の順に、深さに上限なく並ぶ", () => {
    const rows = flatRows(buildTree(town()), new Set());
    expect(rows.map((r) => `${r.agent.id}:${r.depth}`)).toEqual(["r1:0", "c1:1", "g1:2", "h1:3", "c2:1", "r2:0"]);
    expect(rows.filter((r) => r.first).map((r) => r.agent.id)).toEqual(["r1", "r2"]);
    expect(rows.find((r) => r.agent.id === "h1")!.hasKids).toBe(false);
  });
  test("折りたたむと子孫を隠し、配下の数を付ける", () => {
    const rows = flatRows(buildTree(town()), new Set(["c1"]));
    expect(rows.map((r) => r.agent.id)).toEqual(["r1", "c1", "c2", "r2"]);
    expect(rows[1].sub).toEqual({ total: 2, working: 1, needs: 1 });
    expect(rows[0].sub).toBeNull();
  });
  test("子のいない人を折りたたみに入れても何も変わらない", () => {
    expect(flatRows(buildTree(town()), new Set(["r2"])).slice(-1)[0].sub).toBeNull();
  });
});

describe("subOf", () => {
  test("親自身は数えず、子孫の作業中と人の番を数える", () => {
    const tr = buildTree(town());
    expect(subOf(tr.byId.get("r1")!, tr.childrenOf)).toEqual({ total: 4, working: 2, needs: 2 });
  });
});

describe("sinceOf", () => {
  test("作業中はターンの開始、それ以外は最後の更新", () => {
    const a = ag("a", null, "running", { report: { turn_started_at: 5, updated_at: 9 } });
    expect(sinceOf(a, "working")!.at).toBe(5);
    expect(sinceOf(a, "idle")!.at).toBe(9);
    expect(sinceOf({ ...a, report: null, lastActivityAt: undefined, startedAt: undefined }, "idle")).toBeNull();
  });
});
