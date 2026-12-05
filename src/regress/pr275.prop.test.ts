// PR #275（#271）: agent team のお手紙が町の行に結び付かなかった。
// 画面側: チームメイトが送った宛先（team-lead、main、チームメイトの名前）を町の全員から名前で引き、リードに結べず、
// 別のチームの同じ名前のチームメイトがいると1人に決まらなかった。
// hook 側: in-process のチームメイトが送った記録を書かず（書くならリードの id で書くことになり、リードが送ったことになる）。
// 性質（画面）: チームメイト T が送った記録の封筒は、宛先が team-lead か main なら T のリードへ、チームメイトの名前なら
// T のチームの同じ名前の1人へ飛ぶ。別のチームに同じ名前がいても、そちらへは飛ばない
// 性質（hook）: agent_id の付いた SendMessage の PostToolUse は、送り手を sub-<agent_id>@<session_id の先頭8字> とした
// sent を1件だけ letters.jsonl に書き、リードの session_id を送り手にしない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { flightsOf, type LetterRec } from "../letters";
import type { Agent } from "../model";

const hex = (n: number) => fc.stringMatching(new RegExp(`^[0-9a-f]{${n}}$`));
const uuid = fc.tuple(hex(8), hex(4), hex(4), hex(4), hex(12)).map((p) => p.join("-"));
const NAMES = ["researcher", "tester", "writer", "reviewer"];
// 1つのチーム。チームの中で名前は重ならない（Claude Code のチームの決まり）。チームどうしでは重なる
const teamNames = fc.uniqueArray(fc.constantFrom(...NAMES), { minLength: 2, maxLength: 4 });

const agent = (over: Partial<Agent>): Agent => ({ name: "x", kind: "terminal", state: "idle", cwd: "/w/p", canSend: false, parent: null, ...over }) as Agent;

describe("PR #275 agent team のお手紙", () => {
  test("PR#275 チームメイトの宛先は、送り手のチームの中で引く", () => {
    fc.assert(
      fc.property(teamNames, teamNames, fc.nat(), fc.nat(), fc.boolean(), fc.constantFrom("team-lead", "main", "name"), (n1, n2, si, ti, sameProject, kind) => {
        const L1 = agent({ id: "11111111-0000-4000-8000-000000000001", name: "proj" });
        const L2 = agent({ id: "22222222-0000-4000-8000-000000000002", name: sameProject ? "proj" : "other" });
        const t1 = n1.map((name, i) => agent({ id: `sub-a${i}@11111111`, name, kind: "teammate", parent: L1.id }));
        const t2 = n2.map((name, i) => agent({ id: `sub-b${i}@22222222`, name, kind: "teammate", parent: L2.id }));
        const town = [L1, L2, ...t1, ...t2];
        const from = t1[si % t1.length];
        const others = t1.filter((t) => t.id !== from.id);
        const target = others[ti % others.length];
        const to = kind === "name" ? target.name : kind;
        const want = kind === "name" ? target.id : L1.id;
        const rec: LetterRec = { ev: "sent", id: "r1", at: 1_800_000_000_000, kind: "send", from: from.id, to, to_id: null, summary: "s" };
        const fl = flightsOf([rec], town);
        expect(fl.map((f) => [f.from, f.to])).toEqual([[from.id, want]]);
      }),
    );
  });

  test("PR#275 hook はチームメイトが送ったお手紙をチームメイトの行の id で書く", () => {
    const hook = join(import.meta.dir, "..", "..", "hooks", "fc-report.py");
    fc.assert(
      fc.property(uuid, hex(16), fc.constantFrom("team-lead", "main", "researcher"), fc.string({ minLength: 1, maxLength: 20 }), (sid, agentId, to, summary) => {
        const home = mkdtempSync(join(tmpdir(), "pr275-"));
        try {
          const fcd = join(home, ".family-computing");
          // 書き込み先は全部一時ディレクトリ。継いだ FC_REPORT_OFF などで黙って終わらないよう、env は空から作る
          const env = {
            HOME: home, PATH: process.env.PATH ?? "/usr/bin:/bin",
            FC_STATE_DIR: join(fcd, "state"), FC_LETTERS: join(fcd, "letters.jsonl"), FC_PERM_DIR: join(fcd, "perm"), FC_IDS_DIR: join(fcd, "ids"),
          };
          const data = {
            session_id: sid, agent_id: agentId, hook_event_name: "PostToolUse", cwd: "/w/p", tool_name: "SendMessage",
            tool_input: { to, summary, message: "本文" }, tool_response: { success: true },
          };
          const r = Bun.spawnSync(["python3", hook, "PostToolUse"], { stdin: new TextEncoder().encode(JSON.stringify(data)), env });
          expect(r.exitCode).toBe(0);
          const lines = existsSync(env.FC_LETTERS) ? readFileSync(env.FC_LETTERS, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
          const sent = lines.filter((x) => x.ev === "sent");
          expect(sent.map((x) => x.from)).toEqual([`sub-${agentId}@${sid.slice(0, 8)}`]);
          expect(sent[0].to).toBe(to);
        } finally {
          rmSync(home, { recursive: true, force: true });
        }
      }),
      { numRuns: 30 },
    );
  }, 120_000);
});
