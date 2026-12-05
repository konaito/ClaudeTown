// PR #273（#266）: 子が /clear した後と、アプリの外の親が /clear した後に、親子がつながらなくなった。
// /clear で session id が変わっても claude のプロセス（CLAUDE_PID）は同じだが、前の id と今の id を結ぶ記録がどこにも無かった。
// 直した後は、状態 hook が pid ごとに名乗った id の並びを ids/<pid>.json に残し、アプリ（Rust）がそれで前の id と今の id を結ぶ。
// 性質: 同じ pid で startup の後に /clear（SessionEnd reason=clear と SessionStart source=clear）を何度くり返し、
// 間にほかの入力が挟まっても、ids/<pid>.json の並びは名乗った id を名乗った順に1回ずつ持ち、最後が今の id になる。
// 同じ pid で新しいプロセスが始まれば（startup、resume。pid の使い回し）、並びはその id だけから始め直す
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOOK = join(import.meta.dir, "..", "..", "hooks", "fc-report.py");
const hex = (n: number) => fc.stringMatching(new RegExp(`^[0-9a-f]{${n}}$`));
const uuid = fc.tuple(hex(8), hex(4), hex(4), hex(4), hex(12)).map((p) => p.join("-"));
// 1つの id の間に挟まるほかの入力
const between = fc.array(fc.constantFrom("UserPromptSubmit", "PreToolUse", "Stop"), { maxLength: 1 });

describe("PR #273 /clear をまたいだ id の並び", () => {
  test("PR#273 同じ pid で名乗った id を順に残し、新しいプロセスの始まりで始め直す", () => {
    fc.assert(
      fc.property(fc.uniqueArray(uuid, { minLength: 2, maxLength: 4 }), fc.array(between, { minLength: 4, maxLength: 4 }), fc.constantFrom("startup", "resume"), uuid, (ids, mids, restart, next) => {
        fc.pre(!ids.includes(next));
        const home = mkdtempSync(join(tmpdir(), "pr273-"));
        try {
          const fcd = join(home, ".family-computing");
          // sweep は死んだ pid の並びを消すので、生きている pid（この試験のプロセス）を使う。
          // 書き込み先は全部一時ディレクトリ。継いだ FC_REPORT_OFF などで黙って終わらないよう、env は空から作る
          const pid = String(process.pid);
          const env = {
            HOME: home, PATH: process.env.PATH ?? "/usr/bin:/bin", CLAUDE_PID: pid,
            FC_STATE_DIR: join(fcd, "state"), FC_LETTERS: join(fcd, "letters.jsonl"), FC_PERM_DIR: join(fcd, "perm"), FC_IDS_DIR: join(fcd, "ids"),
          };
          const run = (data: Record<string, unknown>) => {
            const r = Bun.spawnSync(["python3", HOOK, String(data.hook_event_name)], { stdin: new TextEncoder().encode(JSON.stringify({ cwd: "/w/p", ...data })), env });
            expect(r.exitCode).toBe(0);
          };
          const other = (sid: string, ev: string) =>
            run(ev === "PreToolUse" ? { session_id: sid, hook_event_name: ev, tool_name: "Bash", tool_input: { command: "ls" } }
              : ev === "Stop" ? { session_id: sid, hook_event_name: ev, last_assistant_message: "おわり" }
              : { session_id: sid, hook_event_name: ev, prompt: "やって" });
          const chain = () => {
            const p = join(env.FC_IDS_DIR, `${pid}.json`);
            return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")).ids ?? []) : [];
          };
          ids.forEach((sid, i) => {
            if (i === 0) run({ session_id: sid, hook_event_name: "SessionStart", source: "startup" });
            else {
              run({ session_id: ids[i - 1], hook_event_name: "SessionEnd", reason: "clear" });
              run({ session_id: sid, hook_event_name: "SessionStart", source: "clear" });
            }
            for (const ev of mids[i]) other(sid, ev);
          });
          expect(chain()).toEqual(ids);
          // 同じ pid で新しいプロセスが始まった
          run({ session_id: next, hook_event_name: "SessionStart", source: restart });
          expect(chain()).toEqual([next]);
        } finally {
          rmSync(home, { recursive: true, force: true });
        }
      }),
      { numRuns: 10 },
    );
  }, 180_000);
});
