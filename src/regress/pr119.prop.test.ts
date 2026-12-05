// PR #119: チームメイトの会話で、リードからの文（conv.rs が from="teammate:team-lead" に直す）に町のリードの顔が出なかった。
// 送り手を町の全員から名前で引いていたので、team-lead という名前の人はおらず、別のチームに同じ名前のチームメイトがいると決まらなかった
// 性質: 会話を開いているのがチームメイトかリードのとき、teammate:team-lead はそのチームのリードに、teammate:<名前> はそのチームの
// 同じ名前のチームメイトに結ぶ。別のチームに同じ名前がいても、そちらには結ばない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import * as L from "../letters";
import type { Agent } from "../model";

const resolvePeer: (raw: string | null | undefined, name: string | null | undefined, me: Agent, agents: Agent[]) => string | null = L.resolvePeer;

const NAMES = ["researcher", "tester", "writer", "reviewer"];
const teamNames = fc.uniqueArray(fc.constantFrom(...NAMES), { minLength: 2, maxLength: 4 });
const agent = (over: Partial<Agent>): Agent => ({ name: "x", kind: "terminal", state: "idle", cwd: "/w/p", canSend: false, parent: null, ...over }) as Agent;

describe("PR #119 チームメイトの会話のお手紙の送り手", () => {
  test("PR#119 teammate: の送り手は、会話を開いたセッションのチームの中で引く", () => {
    fc.assert(
      fc.property(teamNames, teamNames, fc.nat(), fc.nat(), fc.boolean(), fc.boolean(), fc.boolean(), (n1, n2, mi, fi, meIsLead, fromLead, sameProject) => {
        const L1 = agent({ id: "11111111-0000-4000-8000-000000000001", name: "proj" });
        const L2 = agent({ id: "22222222-0000-4000-8000-000000000002", name: sameProject ? "proj" : "other" });
        const t1 = n1.map((name, i) => agent({ id: `sub-a${i}@11111111`, name, kind: "teammate", parent: L1.id }));
        const t2 = n2.map((name, i) => agent({ id: `sub-b${i}@22222222`, name, kind: "teammate", parent: L2.id }));
        const town = [L1, L2, ...t1, ...t2];
        const me = meIsLead ? L1 : t1[mi % t1.length];
        const others = t1.filter((t) => t.id !== me.id);
        // リードが開いた会話にリードからの文は来ないので、そのときは同じチームのチームメイトから
        const lead = fromLead && !meIsLead;
        const from = others[fi % others.length];
        const raw = lead ? "teammate:team-lead" : `teammate:${from.name}`;
        expect(resolvePeer(raw, lead ? "team-lead" : from.name, me, town)).toBe(lead ? L1.id : from.id);
      }),
    );
  });
});
