// PR #213（#212）: scripts/native/survey.py が、生きているセッションの記録の置き場の名前を str.isalnum で作っていた。
// 「あ」も英数字として残すので、日本語を含む cwd のセッションの jsonl を見落とした。sub-agent の meta.json が壊れていると落ちた
// 性質: どんな cwd（日本語、絵文字、空白、記号）の生きているセッションでも、Claude Code の置き場の名前
// （src-tauri/src/native/sessions.rs の project_dir_name: ASCII の英数字のほかを - にする）で jsonl を見つける。
// sub-agent の meta.json が JSON でなくても、object でなくても、0 で終わる
// survey.py は読むだけ。読む場所は引数の一時ディレクトリだけで、本物の ~/.claude は読まない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SURVEY = join(import.meta.dir, "..", "native", "survey.py");
// /usr/bin/python3（Command Line Tools）は起動に1秒ほどかかることがあるので、PATH の python3 を先に使う
const PY = Bun.which("python3") ?? "/usr/bin/python3";

// Rust の project_dir_name と同じ。chars() と同じくコードポイントごとに見る
const projectDirName = (cwd: string) => Array.from(cwd).map((c) => (/^[A-Za-z0-9]$/.test(c) ? c : "-")).join("");

const cwdArb = fc
  .array(fc.string({ unit: fc.constantFrom("a", "Z", "1", "あ", "漢", "é", "😀", " ", ".", "_", "-"), minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 4 })
  .map((parts) => "/Users/u/" + parts.join("/"));
const metaArb = fc.constantFrom('{"agentType":"general-purpose"}', '{"finished":true}', "{壊れた", "", "[1, 2]", "null", '"文字列"');

// 生きているセッションを1つ置いた ~/.claude の形を作り、survey.py を走らせる
function survey(cwd: string, sid: string, meta: string) {
  const root = mkdtempSync(join(tmpdir(), "pr213-"));
  try {
    // 生きているセッションの印は、生きている pid。この試験のプロセスの pid を使う
    mkdirSync(join(root, "sessions"), { recursive: true });
    writeFileSync(join(root, "sessions", `${process.pid}.json`), JSON.stringify({ pid: process.pid, cwd, sessionId: sid }));
    const base = join(root, "projects", projectDirName(cwd), sid);
    mkdirSync(join(base, "subagents"), { recursive: true });
    writeFileSync(`${base}.jsonl`, JSON.stringify({ type: "user", sessionId: sid }) + "\n");
    writeFileSync(join(base, "subagents", "agent-a1.meta.json"), meta);
    writeFileSync(join(base, "subagents", "agent-a1.jsonl"), JSON.stringify({ type: "user", isSidechain: true, sessionId: sid }) + "\n");
    const r = Bun.spawnSync([PY, "-E", "-s", SURVEY, root], { env: { PATH: "/usr/bin:/bin", HOME: root } });
    return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString().split("\n").slice(-3).join("\n") };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("PR #213 survey.py の日本語の cwd と壊れた meta.json", () => {
  test("PR#213 どんな cwd の生きているセッションも、Claude Code の置き場の名前で jsonl を見つける", () => {
    fc.assert(
      fc.property(cwdArb, fc.uuid(), (cwd, sid) => {
        const r = survey(cwd, sid, '{"agentType":"general-purpose"}');
        expect({ code: r.code, err: r.err }).toEqual({ code: 0, err: "" });
        expect(r.out).toContain("生きているセッション 1 ");
        expect(r.out).not.toContain("jsonl が見つからない");
      }),
      { numRuns: 30 },
    );
  }, 120000);

  test("PR#213 生きているセッションの sub-agent の meta.json が JSON でも object でもなくても 0 で終わる", () => {
    fc.assert(
      fc.property(fc.constantFrom("/Users/u/a", "/Users/u/あ"), fc.uuid(), metaArb, (cwd, sid, meta) => {
        const r = survey(cwd, sid, meta);
        expect({ code: r.code, err: r.err }).toEqual({ code: 0, err: "" });
      }),
      { numRuns: 20 },
    );
  }, 120000);
});
