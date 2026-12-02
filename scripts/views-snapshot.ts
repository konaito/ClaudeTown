// 中央のペインのビュー（#343）を、人数の多い町で見るための合成の一覧。ブラウザの見た目の確認（bun run dev）で使う。
//   bun run scripts/views-snapshot.ts [世帯の数 8] [人数 60] > public/dev-snapshot.json
// 本物のセッションは使わない。id、親子、様子は引数から決め打ちで作るので、毎回同じ町になる（時刻だけは今から数える）。
// 深さはひ孫（4段目）まで作る。様子は Rust の snapshot と同じ形（state、report.phase、closeCheck）で書く。
const households = Number(process.argv[2] ?? 8);
const total = Number(process.argv[3] ?? 60);
if (!(households >= 1 && total >= households)) throw new Error("世帯の数 <= 人数 にする");
const now = Date.now();
const id = (i: number) => `c${i.toString(16).padStart(7, "0")}-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;
const PROJECTS = ["claude-town", "lifeos", "sidenote", "receipt-cam", "aimokuyokai", "ccn", "meta", "takken", "void-app", "incertotech"];
const TASKS = ["Kanban のカラムを足す", "ログイン画面の文言を直す", "D1 のスキーマを足す", "PR のレビューに答える", "起動時間を測る", "README を直す", "CI の失敗を調べる", "OCR の精度を比べる"];
const DOING = ["Bash: bun test", "Edit: src/App.tsx", "Read: README.md", "Grep: moodOf", "WebFetch: docs"];
type A = Record<string, unknown> & { id: string; parent: string | null };
const agents: A[] = [];
const depthOf = new Map<string, number>();
const rootOf = (x: string): string => { const a = agents.find((y) => y.id === x)!; return a.parent ? rootOf(a.parent) : a.id; };
for (let i = 0; i < total; i++) {
  let parent: string | null = null;
  if (i >= households) {
    // 世帯は i で順に配る。親は、その世帯の前にいる人のうち深さ3より浅い人から、i で決め打ちに選ぶ（深さがばらける）
    const h = id((i % households) + 1);
    const cands = agents.filter((a) => (depthOf.get(a.id) ?? 0) < 3 && rootOf(a.id) === h);
    parent = cands[(i * 7) % cands.length].id;
  }
  const me = id(i + 1);
  depthOf.set(me, parent ? (depthOf.get(parent) ?? 0) + 1 : 0);
  const root = parent ? agents.find((a) => a.id === rootOf(parent))! : null;
  const project = root ? String(root.name) : PROJECTS[i % PROJECTS.length];
  // 様子: 5人に1人が作業中、9人に1人が承認待ち、7人に1人が返事待ち、11人に1人が完了、残りは待機
  const k = i % 63;
  const state = k % 5 === 0 ? "running" : k % 9 === 4 ? "waiting_permission" : "idle";
  const phase = state === "running" ? "working" : state === "waiting_permission" ? "needs_you" : k % 7 === 3 ? "needs_you" : "resting";
  const started = now - (total - i) * 90_000;
  const task = TASKS[i % TASKS.length];
  agents.push({
    id: me, name: project, kind: "terminal", source: "app", state, cwd: `/tmp/views-town/${project}${parent ? `/kid-${i}` : ""}`, project,
    canSend: true, parent, startedAt: started, lastActivityAt: now - ((i * 37) % 900) * 1000,
    capabilities: { send: true, permissions: true, interrupt: true, stop: true, terminal: true },
    closeCheck: state === "idle" && phase === "resting" && k % 11 === 2 ? { status: "ok", short: "PR をマージした" } : null,
    report: {
      phase, asked: task, doing: state === "running" ? DOING[i % DOING.length] : null,
      said: phase === "needs_you" ? "どちらの案で進めるか決めてほしい" : "終わった",
      // hook（hooks/fc-report.py）と同じ書き方。承認は「承認待ち: 道具」、Stop の問いかけは「質問に答えてほしい」と next に問い
      needs: state === "waiting_permission" ? `承認待ち: Bash: rm -rf /tmp/views-town/${i}` : phase === "needs_you" ? "質問に答えてほしい" : null,
      next: phase === "needs_you" && state !== "waiting_permission" ? "案 A と案 B のどちらにするか" : null, turn_started_at: state === "running" ? now - ((i * 53) % 1200) * 1000 : undefined,
      updated_at: now - ((i * 41) % 3000) * 1000,
      pending: state === "waiting_permission" ? { tool: "Bash", summary: `rm -rf /tmp/views-town/${i}`, detail: "" } : null,
    },
  });
}
console.log(JSON.stringify({ agents, letters: [], fetched_at: now }));
