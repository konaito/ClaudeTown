// 反応の計測（scripts/bench.ts の latency の場面、#349）で、FC_CLAUDE_BIN に渡す claude の代役。チャットの送信を受ける。
// 開発版が PTY の中で `<代役> --session-id <id> [--name <名前>]` と起動する（bench.ts は bun の絶対パスでこれを呼ぶ sh を FC_CLAUDE_BIN にする）。
// 起動したら FC_CLAUDE_HOME（合成の ~/.claude）に sessions/<pid>.json（待機、起動済みの印つき）と会話の jsonl を書き、入力欄の ❯ を出す。
// 貼り付け（\x1b[200~ … \x1b[201~）と Enter（\r）を受けたら、その文を本物の claude と同じく会話の jsonl に user の行として足し、
// FC_BENCH_CHAT_LOG があれば受け取った文を1行ずつ書く（bench.ts が、送った文が届いたかを突き合わせる）。返事は書かない。
// FC_CLAUDE_HOME が無ければ何も書かない（本物の ~/.claude には書かない）
import fs from "node:fs";
import path from "node:path";
import { projectDirName } from "./bench-town";

const argv = process.argv.slice(2);
const at = argv.indexOf("--session-id");
const id = at >= 0 ? argv[at + 1] : crypto.randomUUID();
const home = process.env.FC_CLAUDE_HOME;
const got = process.env.FC_BENCH_CHAT_LOG;
const cwd = process.env.FC_BENCH_CHAT_CWD || process.cwd();
const now = Date.now();
const jsonl = home ? path.join(home, "projects", projectDirName(cwd), `${id}.jsonl`) : null;
const row = home ? path.join(home, "sessions", `${process.pid}.json`) : null;

function writeRow(updatedAt: number) {
  if (!row) return;
  // updatedAt を startedAt より進めておく（起動済みの印。composer.rs の gate_of）
  fs.writeFileSync(row, JSON.stringify({ pid: process.pid, sessionId: id, cwd, startedAt: now, kind: "interactive", entrypoint: "cli", status: "idle", updatedAt, name: "chat" }));
}
const line = (o: object) => { if (jsonl) fs.appendFileSync(jsonl, JSON.stringify({ ...o, timestamp: new Date().toISOString(), cwd, sessionId: id }) + "\n"); };

if (home && jsonl) {
  fs.mkdirSync(path.dirname(jsonl), { recursive: true });
  fs.mkdirSync(path.join(home, "sessions"), { recursive: true });
  line({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "計測の代役。送られた文を記録に足す" }] } });
  writeRow(now + 1);
}

const prompt = () => process.stdout.write("\r\n❯ ");
process.stdout.write("\x1b[2J\x1b[H bench chat\r\n");
prompt();
if (process.stdin.isTTY) process.stdin.setRawMode(true);
let buf = "";
process.stdin.on("data", (d) => {
  buf += d.toString("utf8");
  for (let k = buf.indexOf("\r"); k >= 0; k = buf.indexOf("\r")) {
    const text = buf.slice(0, k).replace(/\x1b\[20[01]~/g, "").trim();
    buf = buf.slice(k + 1);
    if (!text) { prompt(); continue; }
    line({ type: "user", message: { role: "user", content: text } });
    writeRow(Date.now());
    if (got) fs.appendFileSync(got, JSON.stringify({ at: Date.now(), text }) + "\n");
    process.stdout.write(`\r\n  受け取った: ${text.slice(0, 60)}`);
    prompt();
  }
});
