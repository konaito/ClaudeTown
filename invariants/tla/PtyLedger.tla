---------------------------- MODULE PtyLedger ----------------------------
\* 端末の台帳 terminals.json の書き方（src-tauri/src/pty.rs、#152）。行番号は origin/main 5e5d642 の pty.rs。
\* 端末の表 PROCS の変化（起動、終わり、settle）のたびに persist が呼ばれ、WRITE の錠の中で中身を写して書く。
\* アプリを終えるとき（kill_all）は begin_shutdown が WRITE の錠の中で SHUTTING を立て、その後の persist は書かない。
\*
\* 確かめる不変条件
\*   ShutdownFreezes     終える途中に入った後は、台帳のファイルが変わらない
\*   PendingKept         まだ立て直していない分（pending）は、settle で外すまでファイルに残る
\*   QuiescentConsistent 終える途中でなく、書き直しの途中の persist が無いとき、ファイルは「生きている端末 ∪ pending」と同じ
\*                       （古い中身が後から書かれて残ることが無い）
EXTENDS FiniteSets, Naturals

CONSTANTS Ids,   \* このアプリが立てる端末の id
          P0     \* 前回の台帳の分（open_ledger で読んだ pending）

ASSUME Ids \cap P0 = {}

VARIABLES procs,      \* 台帳の錠 PROCS の中の端末（pty.rs 61 行）
          used,       \* 一度でも立てた id（同じ id は2回立てない）
          closing,    \* 画面から閉じた（kill で SIGHUP を送った、813〜825 行）がまだ表にある端末
          pending,    \* LEDGER.pending（302〜306 行）
          file,       \* terminals.json の中身（id の集まり）
          shutting,   \* SHUTTING（308 行）
          wlock,      \* WRITE の錠の持ち主（310 行）。0（誰も持っていない）か task の番号
          tasks,      \* 呼ばれた persist。番号 -> [st, pend, live]
          ntask,
          frozen      \* 終える途中に入ったときのファイル

vars == <<procs, used, closing, pending, file, shutting, wlock, tasks, ntask, frozen>>

MaxTasks == 2 * Cardinality(Ids) + Cardinality(P0)

Init == /\ procs = {} /\ used = {} /\ closing = {}
        /\ pending = P0
        /\ file = P0            \* open_ledger は読んだだけで書かない（328〜332 行）。ファイルは前回のまま
        /\ shutting = FALSE /\ wlock = 0
        /\ tasks = [k \in {} |-> 0] /\ ntask = 0 /\ frozen = {}

\* persist を1つ呼ぶ（呼んだ側の変化の後）
Call(t) == /\ ntask < MaxTasks
           /\ tasks' = [k \in DOMAIN tasks \cup {ntask + 1} |-> IF k = ntask + 1 THEN [st |-> "wait", pend |-> {}, live |-> {}] ELSE tasks[k]]
           /\ ntask' = ntask + 1

\* launch: 表に入れて persist（477〜481 行）
Spawn(i) == /\ i \notin used /\ ~shutting
            /\ procs' = procs \cup {i} /\ used' = used \cup {i}
            /\ Call(0)
            /\ UNCHANGED <<closing, pending, file, shutting, wlock, frozen>>

\* 画面から閉じる（kill、813〜825 行）。SIGHUP を送るだけで、表からは外さない
Close(i) == /\ i \in procs /\ i \notin closing
            /\ closing' = closing \cup {i}
            /\ UNCHANGED <<procs, used, pending, file, shutting, wlock, tasks, ntask, frozen>>

\* claude が終わった（閉じた、自分で終わった、終えるときに止めた）。200ms 待ってから表から外して persist（483〜499 行）
Exit(i) == /\ i \in procs
           /\ procs' = procs \ {i} /\ closing' = closing \ {i}
           /\ Call(0)
           /\ UNCHANGED <<used, pending, file, shutting, wlock, frozen>>

\* settle: pending から外して persist（335〜340 行）
Settle(e) == /\ e \in pending
             /\ pending' = pending \ {e}
             /\ Call(0)
             /\ UNCHANGED <<procs, used, closing, file, shutting, wlock, frozen>>

\* begin_shutdown: WRITE の錠の中で SHUTTING を立てる（370〜373 行、kill_all 835 行）
BeginShutdown == /\ ~shutting /\ wlock = 0
                 /\ shutting' = TRUE /\ frozen' = file
                 /\ UNCHANGED <<procs, used, closing, pending, file, wlock, tasks, ntask>>

\* persist: WRITE を取る（345 行）。終える途中なら何もせず返す（346〜348 行）
Acquire(k) == /\ tasks[k].st = "wait" /\ wlock = 0
              /\ IF shutting
                    THEN /\ tasks' = [tasks EXCEPT ![k].st = "done"] /\ wlock' = 0
                    ELSE /\ tasks' = [tasks EXCEPT ![k].st = "held"] /\ wlock' = k
              /\ UNCHANGED <<procs, used, closing, pending, file, shutting, ntask, frozen>>

\* LEDGER の錠の中で pending を写す（349 行）
SnapPending(k) == /\ tasks[k].st = "held"
                  /\ tasks' = [tasks EXCEPT ![k].st = "pend", ![k].pend = pending]
                  /\ UNCHANGED <<procs, used, closing, pending, file, shutting, wlock, ntask, frozen>>

\* PROCS の錠の中で生きている端末を写す（350〜352 行）
SnapProcs(k) == /\ tasks[k].st = "pend"
                /\ tasks' = [tasks EXCEPT ![k].st = "snap", ![k].live = procs]
                /\ UNCHANGED <<procs, used, closing, pending, file, shutting, wlock, ntask, frozen>>

\* 錠の外の変化の後、tmp に書いて rename し、WRITE を放す（353〜367 行）
Write(k) == /\ tasks[k].st = "snap"
            /\ file' = tasks[k].live \cup tasks[k].pend
            /\ tasks' = [tasks EXCEPT ![k].st = "done"] /\ wlock' = 0
            /\ UNCHANGED <<procs, used, closing, pending, shutting, ntask, frozen>>

Next == \/ \E i \in Ids : Spawn(i) \/ Close(i) \/ Exit(i)
        \/ \E e \in P0 : Settle(e)
        \/ BeginShutdown
        \/ \E k \in DOMAIN tasks : Acquire(k) \/ SnapPending(k) \/ SnapProcs(k) \/ Write(k)

Spec == Init /\ [][Next]_vars

Quiet == \A k \in DOMAIN tasks : tasks[k].st = "done"

ShutdownFreezes == shutting => file = frozen
PendingKept == pending \subseteq file
QuiescentConsistent == (~shutting /\ Quiet) => file = procs \cup pending
TypeOK == wlock \in {0} \cup DOMAIN tasks
=============================================================================
