// PR #145: in-process のチームメイトと sub-agent の入力は、リードの session_id に agent_id が付いて届く。
// 状態 hook はそれをリードの入力として書き、リードのカードの「している事」「道具の数」「最後の返事」「頼まれた事」が
// チームメイトのものに置き換わっていた
// 性質: リードが作業中の状態から、agent_id の付いた入力（PreToolUse、PostToolUse、Stop、UserPromptSubmit）を
// どの順にいくつ受けても、リードの状態ファイルの doing、tools、said、asked、next は変わらない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOOK = join(import.meta.dir, "..", "..", "hooks", "fc-report.py");
const KEYS = ["doing", "tools", "said", "asked", "next"] as const;

const hex = (n: number) => fc.stringMatching(new RegExp(`^[0-9a-f]{${n}}$`));
const uuid = fc.tuple(hex(8), hex(4), hex(4), hex(4), hex(12)).map((p) => p.join("-"));
const text = fc.string({ minLength: 1, maxLength: 30 });

// チームメイトの入力1件
const teammateEvent = fc.oneof(
  fc.record({ hook_event_name: fc.constant("PreToolUse"), tool_name: fc.constantFrom("Bash", "Edit", "Read"), tool_input: fc.record({ command: text, file_path: text }) }),
  fc.record({ hook_event_name: fc.constant("PostToolUse"), tool_name: fc.constantFrom("Bash", "Edit", "Read"), tool_input: fc.record({ command: text }) }),
  fc.record({ hook_event_name: fc.constant("Stop"), last_assistant_message: fc.oneof(text, text.map((t) => `${t}\nどっちにする？`)) }),
  fc.record({ hook_event_name: fc.constant("UserPromptSubmit"), prompt: text }),
);

function run(env: Record<string, string>, data: Record<string, unknown>) {
  const r = Bun.spawnSync(["python3", HOOK, String(data.hook_event_name)], { stdin: new TextEncoder().encode(JSON.stringify(data)), env });
  expect(r.exitCode).toBe(0);
}

describe("PR #145 チームメイトの入力とリードの状態", () => {
  test("PR#145 agent_id の付いた入力は、リードの doing、tools、said、asked、next を変えない", () => {
    fc.assert(
      fc.property(uuid, hex(16), fc.array(teammateEvent, { minLength: 1, maxLength: 4 }), (sid, agentId, evs) => {
        const home = mkdtempSync(join(tmpdir(), "pr145-"));
        try {
          const fcd = join(home, ".family-computing");
          // 書き込み先は全部一時ディレクトリ。継いだ FC_REPORT_OFF などで黙って終わらないよう、env は空から作る
          const env = {
            HOME: home, PATH: process.env.PATH ?? "/usr/bin:/bin",
            FC_STATE_DIR: join(fcd, "state"), FC_LETTERS: join(fcd, "letters.jsonl"), FC_PERM_DIR: join(fcd, "perm"), FC_IDS_DIR: join(fcd, "ids"),
          };
          // リード自身の入力で、作業中の状態を作る
          run(env, { session_id: sid, hook_event_name: "UserPromptSubmit", cwd: "/w/p", prompt: "本人の依頼" });
          run(env, { session_id: sid, hook_event_name: "PreToolUse", cwd: "/w/p", tool_name: "Bash", tool_input: { command: "bun test" } });
          const file = join(env.FC_STATE_DIR, `${sid}.json`);
          const pick = () => { const s = JSON.parse(readFileSync(file, "utf8")); return Object.fromEntries(KEYS.map((k) => [k, s[k] ?? null])); };
          const before = pick();
          for (const e of evs) run(env, { session_id: sid, agent_id: agentId, cwd: "/w/p", ...e });
          expect(pick()).toEqual(before);
        } finally {
          rmSync(home, { recursive: true, force: true });
        }
      }),
      { numRuns: 15 },
    );
  }, 120_000);
});
