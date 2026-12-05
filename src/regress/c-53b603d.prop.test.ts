// C:53b603d: 別のセッションから届いた文は <cross-session-message ...> で包まれている。
// hooks/fc-report.py は UserPromptSubmit の文の1行目を「頼まれたこと」（asked）にするが、包みを外していなかったので、
// カードの札に「<cross-session-message from=...>」が出た
// 性質: 包みの中の本文の1行目が何であっても（from 行が前に付いていても）、asked は包みでも from 行でもなく、本文の1行目になる
// fc-report.py を python3 で子プロセスとして走らせる。HOME を一時ディレクトリにし、書くのはその下の .family-computing だけ
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPORT = join(import.meta.dir, "..", "..", "hooks", "fc-report.py");
// /usr/bin/python3（Command Line Tools）は起動に1秒ほどかかることがあるので、PATH の python3 を先に使う
const PY = Bun.which("python3") ?? "/usr/bin/python3";

// 本文の1行目。前後の空白や見出しの記号が無く、空白は1つずつの文
const word = fc.string({ unit: fc.constantFrom("a", "Z", "あ", "直", "し", "て", "#", "1", "?"), minLength: 1, maxLength: 8 });
const firstLine = fc.array(word, { minLength: 1, maxLength: 4 }).map((ws) => ws.join(" ")).filter((s) => !/^[#>*\-•● ]/.test(s));
const moreLines = fc.array(fc.string({ unit: fc.constantFrom("b", "い", " ", "<", ">"), maxLength: 10 }), { maxLength: 3 }).map((ls) => ls.map((l) => "\n" + l).join(""));
const fromLine = fc.option(fc.constantFrom("from agent:Mac/dc0ad286/specter via Mac\n", "from meta via Mac\n"), { nil: "" });
const attrs = fc.constantFrom(' from="uds:/tmp/cc-socks/9453.sock" from-name="meta-a3.3" from-mode="bypass"', ' from="meta"', "");

describe("C:53b603d 別セッションの文の包みを外して asked を決める", () => {
  test("C:53b603d 包まれた文の asked は、本文の1行目", () => {
    fc.assert(
      fc.property(attrs, fromLine, firstLine, moreLines, fc.uuid(), (a, from, line, more, sid) => {
        const home = mkdtempSync(join(tmpdir(), "c53b603d-"));
        try {
          const prompt = `<cross-session-message${a}>\n${from}${line}${more}\n</cross-session-message>`;
          const input = JSON.stringify({ session_id: sid, hook_event_name: "UserPromptSubmit", prompt, cwd: home });
          const r = Bun.spawnSync([PY, "-E", "-s", REPORT, "UserPromptSubmit"], { env: { PATH: "/usr/bin:/bin", HOME: home }, stdin: new TextEncoder().encode(input) });
          expect(r.exitCode).toBe(0);
          const st = JSON.parse(readFileSync(join(home, ".family-computing", "state", `${sid}.json`), "utf8"));
          expect(st.asked).toBe(line);
        } finally {
          rmSync(home, { recursive: true, force: true });
        }
      }),
      { numRuns: 30 },
    );
  }, 120000);
});
