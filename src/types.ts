// Rust の命令（src-tauri/src/lib.rs）の応答のうち、画面が読む部分の形。
// 形は実際の応答（session_ops.rs の create_session、dialog.rs の detail）から起こした。
// どのフィールドも無いことがあるので、省略可能にしてある。足すだけで、応答の形は変えない。

/** create_session と resume_session の応答。画面が読むのは id、cwd、pathFallback、accountFallback。
 * pathFallback はログインシェルの PATH を取れずに立てた印（#175）。
 * accountFallback は、cam usage が上限で返らず、アカウントを選ばずに既定のまま立てたときの一言（account.rs、#249） */
export type CreatedSession = { id?: string; cwd?: string; pathFallback?: boolean; accountFallback?: string | null };

/** session_detail（dialog.rs の detail）の応答のうち、承認の欄が読む部分。pending は読む側で配列かどうかを確かめる */
export type SessionDetail = { pending?: unknown; blocked?: unknown };
