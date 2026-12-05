// PR #195（#171）: scripts/hook.py が登録する状態の hook のコマンドが「/usr/bin/python3 <パス>」だった。
// 登録したまま登録先（worktree や安定版の写し）を消すと python3 が 2 で終わり、Claude Code は PreToolUse と UserPromptSubmit の 2 を
// 「止める」と読むので、この機械の全セッションの道具と入力が止まった
// 性質: どんな名前の場所（空白、非 ASCII、引用符、$ を含む）に置いた fc-report.py を install しても、
// 登録されたコマンドは、ファイルがあればそのパスのまま python3 に渡し、ファイルを消した後は 0 で終わる
// 新しく作ったスクリプトを python3 で初めて開くと macOS で1回0.5秒ほどかかるので、numRuns は20にした。
// 書き込み先はすべて一時ディレクトリ（FC_SETTINGS、CT_STABLE_HOME、HOME）。本物の ~/.claude と ~/.family-computing には書かない
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HOOK_PY = join(import.meta.dir, "..", "hook.py");
// /usr/bin/python3（Command Line Tools）は起動に1秒ほどかかることがあるので、PATH の python3 を先に使う
const PY = Bun.which("python3") ?? "/usr/bin/python3";

const dirName = fc.string({ unit: fc.constantFrom("a", "b", " ", "あ", "'", "$", "-", "."), minLength: 1, maxLength: 10 })
  .filter((s) => s !== "." && s !== ".." && !s.includes("/"));

function registered(settings: string): string[] {
  const data = JSON.parse(readFileSync(settings, "utf8"));
  const cmds = new Set<string>();
  for (const groups of Object.values(data.hooks ?? {}) as { hooks: { command: string }[] }[][])
    for (const g of groups) for (const h of g.hooks) cmds.add(h.command);
  return [...cmds];
}

describe("PR #195 登録先が消えても状態の hook は 0 で終わる", () => {
  test("PR#195 登録したコマンドは、ファイルがあればそのパスで動き、消した後は 0 で終わる", () => {
    fc.assert(
      fc.property(dirName, (name) => {
        const tmp = mkdtempSync(join(tmpdir(), "pr195-"));
        try {
          const home = join(tmp, "home");
          const stable = join(tmp, name);
          const script = join(stable, "hooks", "fc-report.py");
          const settings = join(home, ".claude", "settings.json");
          const marker = join(tmp, "ran.txt");
          mkdirSync(join(stable, "hooks"), { recursive: true });
          mkdirSync(join(home, ".claude"), { recursive: true });
          writeFileSync(settings, "{}\n");
          // 本物の fc-report.py の代わりに、受け取った自分のパスを書くだけのスクリプト
          writeFileSync(script, 'import os, sys\nopen(os.environ["MARKER"], "w").write(sys.argv[0])\n');
          const inst = Bun.spawnSync([PY, "-E", "-s", HOOK_PY, "install"], {
            env: { PATH: "/usr/bin:/bin", HOME: home, FC_SETTINGS: settings, CT_STABLE_HOME: stable },
          });
          expect(inst.exitCode).toBe(0);
          const cmds = registered(settings);
          expect(cmds.length).toBeGreaterThan(0);
          const run = (cmd: string) => Bun.spawnSync(["/bin/sh", "-c", cmd], { env: { PATH: "/usr/bin:/bin", HOME: home, MARKER: marker }, stdin: new TextEncoder().encode("{}") });
          for (const cmd of cmds) {
            // ファイルがあれば、そのパスのまま python3 に渡す
            rmSync(marker, { force: true });
            const r = run(cmd);
            expect(r.exitCode).toBe(0);
            expect(existsSync(marker) ? readFileSync(marker, "utf8") : null).toBe(script);
          }
          // 登録先を消しても、どのイベントのコマンドも 0 で終わる
          rmSync(stable, { recursive: true, force: true });
          for (const cmd of cmds) expect(run(cmd).exitCode).toBe(0);
        } finally {
          rmSync(tmp, { recursive: true, force: true });
        }
      }),
      { numRuns: 20 },
    );
  }, 120000);
});
