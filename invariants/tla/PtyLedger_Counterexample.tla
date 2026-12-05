----------------------- MODULE PtyLedger_Counterexample -----------------------
\* 反例のモデル（#ISSUE_CLOSE）。PtyLedger と同じ動き。
\* 決まり（pty.rs 10〜11 行のコメント）: 台帳から外すのは、画面から閉じたときと claude が自分で終わったときだけ。
\* 確かめる不変条件 ClosedIsForgotten: アプリを終え、書き直しの途中の persist が無いとき、画面から閉じた端末はファイルに残らない。
\* 破れる手順: 端末を閉じる（kill は SIGHUP を送るだけ）→ claude が終わる前か、終わって 200ms 待つ間にアプリを終える（begin_shutdown）
\* → 終わりを待つスレッドの persist は書かない → 閉じた端末が台帳に残り、次の起動で立て直される。
\* 閉じてから表を外すまで、claude の終わり（実測 1.27 秒、pty.rs 828 行）と 200ms がかかる
EXTENDS PtyLedger

VARIABLE closedByUser   \* 画面から閉じた端末（Close の後）

CVars == <<vars, closedByUser>>

CInit == Init /\ closedByUser = {}
CNext == \/ \E i \in Ids : Close(i) /\ closedByUser' = closedByUser \cup {i}
         \/ (\/ \E i \in Ids : Spawn(i) \/ Exit(i)
             \/ \E e \in P0 : Settle(e)
             \/ BeginShutdown
             \/ \E k \in DOMAIN tasks : Acquire(k) \/ SnapPending(k) \/ SnapProcs(k) \/ Write(k))
            /\ UNCHANGED closedByUser

ClosedIsForgotten == (shutting /\ Quiet /\ procs = {}) => closedByUser \cap file = {}
=============================================================================
