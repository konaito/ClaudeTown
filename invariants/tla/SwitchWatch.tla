---------------------------- MODULE SwitchWatch ----------------------------
\* モデル・権限モード・effort の切り替えの予約と見張り（src-tauri/src/switch.rs）。行番号は origin/main 5e5d642 の switch.rs。
\* request が予約を BOOK に入れ、running が立っていなければ見張りのスレッドを立てる（182〜198 行）。
\* 見張りは周の頭で、錠の中で予約を写し、空なら running を倒して終わる（216〜227 行）。写した予約を1件ずつ当て、
\* 当て終えたら錠の中で、同じ値のままなら予約から外す（228〜276 行）。cancel は予約を消す（203〜213 行）。
\* 予約の種類（model、mode、effort）は互いに同じ扱いなので、1種類にまとめる。ownership（pty::owns）は常に真とする。
\*
\* 確かめる不変条件
\*   NoStrand    予約が残っていれば running が立っている（予約が見張りなしで置き去りにならない）
\*   OneWatcher  running が立っていれば、動いている見張り（立てかけを含む）はちょうど1つ。倒れていれば0
EXTENDS Naturals, FiniteSets

CONSTANTS Ids, Vals, MaxReq

None == "none"

VARIABLES pending,   \* BOOK.pending（106 行）。id -> 値か None
          running,   \* BOOK.running（113 行）
          spawning,  \* request が running を立て、thread::spawn する前（196〜198 行）
          wpc,       \* 見張りの位置: "off"、"top"、"apply"
          jobs,      \* 周の頭で写した予約（218〜224 行）
          applied,   \* 当てた (id, 値) の列の集まり
          cancelled, \* 取り消した後、同じ値で予約し直していない (id, 値)
          bad,       \* 取り消した値を当てた
          nreq

vars == <<pending, running, spawning, wpc, jobs, applied, cancelled, bad, nreq>>

Init == /\ pending = [i \in Ids |-> None] /\ running = FALSE /\ spawning = 0
        /\ wpc = "off" /\ jobs = [i \in Ids |-> None] /\ applied = {} /\ cancelled = {} /\ bad = FALSE /\ nreq = 0

\* request（182〜195 行）: 錠の中で予約を上書きし、running を立てる。立っていなければ見張りを立てる（錠の外、196〜198 行）
Request(i, v) == /\ nreq < MaxReq
                 /\ pending' = [pending EXCEPT ![i] = v]
                 /\ cancelled' = cancelled \ {<<i, v>>}
                 /\ running' = TRUE
                 /\ spawning' = IF running THEN spawning ELSE spawning + 1
                 /\ nreq' = nreq + 1
                 /\ UNCHANGED <<wpc, jobs, applied, bad>>

SpawnThread == /\ spawning > 0 /\ wpc = "off"
               /\ spawning' = spawning - 1 /\ wpc' = "top"
               /\ UNCHANGED <<pending, running, jobs, applied, cancelled, bad, nreq>>

\* cancel（203〜213 行）
Cancel(i) == /\ pending[i] # None
             /\ cancelled' = cancelled \cup {<<i, pending[i]>>}
             /\ pending' = [pending EXCEPT ![i] = None]
             /\ UNCHANGED <<running, spawning, wpc, jobs, applied, bad, nreq>>

Empty == \A i \in Ids : pending[i] = None

\* 周の頭（218〜227 行）。空なら running を倒し、錠を放した後すぐ return する（1つの段にまとめる）
Top == /\ wpc = "top"
       /\ IF Empty
             THEN /\ running' = FALSE /\ wpc' = "off" /\ jobs' = [i \in Ids |-> None]
             ELSE /\ running' = running /\ wpc' = "apply" /\ jobs' = pending
       /\ UNCHANGED <<pending, spawning, applied, cancelled, bad, nreq>>

\* 写した予約の1件を当てる（229〜240 行の set_model など。live と can_apply、serial の錠の待ちを含む）。
\* 当て終えたら錠の中で、予約がまだ同じ値なら外す（244〜254 行）
Apply(i) == /\ wpc = "apply" /\ jobs[i] # None
            /\ applied' = applied \cup {<<i, jobs[i]>>}
            /\ bad' = (bad \/ <<i, jobs[i]>> \in cancelled)
            /\ pending' = IF pending[i] = jobs[i] THEN [pending EXCEPT ![i] = None] ELSE pending
            /\ jobs' = [jobs EXCEPT ![i] = None]
            /\ UNCHANGED <<running, spawning, wpc, cancelled, nreq>>

\* 当てられない（承認待ち、起動前など。can_apply が偽）ので飛ばす（232〜234 行）
Skip(i) == /\ wpc = "apply" /\ jobs[i] # None
           /\ jobs' = [jobs EXCEPT ![i] = None]
           /\ UNCHANGED <<pending, running, spawning, wpc, applied, cancelled, bad, nreq>>

\* 周の終わりの 0.5 秒の sleep（281 行）の後、頭へ戻る
Loop == /\ wpc = "apply" /\ \A i \in Ids : jobs[i] = None
        /\ wpc' = "top"
        /\ UNCHANGED <<pending, running, spawning, jobs, applied, cancelled, bad, nreq>>

Next == \/ \E i \in Ids, v \in Vals : Request(i, v)
        \/ SpawnThread
        \/ \E i \in Ids : Cancel(i) \/ Apply(i) \/ Skip(i)
        \/ Top \/ Loop

Spec == Init /\ [][Next]_vars

NoStrand == ~Empty => running
OneWatcher == IF running THEN spawning + (IF wpc = "off" THEN 0 ELSE 1) = 1
                         ELSE spawning = 0 /\ wpc = "off"
=============================================================================
