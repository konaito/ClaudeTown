---------------------------- MODULE ComposerQueue ----------------------------
\* チャット欄の送信の預かり（src-tauri/src/composer.rs の send_or_queue、watch_waits、cancel_queued）。行番号は origin/main 5e5d642 の composer.rs。
\* 1つのセッションへの送信を、送った順の番号 1..N で表す。claude の起動（gate が Booting から Ready に変わる）は、いつでも1回だけ起きる。
\* Refused（承認待ち）は Booting と同じ扱い（どちらも何も書かずに返し、見張りは先頭に戻す、789〜790 行）なので省く。
\* Sequential が真のときは、前の送信の命令が返ってから次を呼ぶ（右パネルの送信は busy で1つずつ、src/panel/usePanelSend.ts）。
\*
\* 確かめる不変条件
\*   AtMostOnce  どの文も端末に2回は書かない
\*   NoStrand    預かった文があれば running が立っている（見張りなしで置き去りにならない）
\*   Accounted   命令が返った文は、届けた、預かっている、送っている、取り消して返した、のどれか1つにある
\*   InOrder     端末に書いた順は、送った順（Sequential のとき）
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS N, Sequential

VARIABLES booted,   \* gate が Ready を返すか（起動の印から3秒たったか、591〜609 行）
          cpc,      \* 送信の命令ごとの位置: "idle"、"check"、"deliver"、"push"、"ret"
          queue,    \* Waits.queue（667 行）。番号の列
          sending,  \* Waits.sending（669 行）。0 は無し
          running,  \* Waits.running（672 行）
          spawning, \* running を立てた後、thread::spawn の前（715〜721 行）
          wpc,      \* 見張りの位置: "off"、"top"、"take"、"deliver"、"back"
          wres,     \* 見張りの deliver の結果
          written,  \* 端末に書いた番号の列（deliver が Ready を返した分）
          returned  \* cancel_queued で画面に返した番号

vars == <<booted, cpc, queue, sending, running, spawning, wpc, wres, written, returned>>

Init == /\ booted = FALSE /\ cpc = [m \in 1..N |-> "idle"] /\ queue = <<>> /\ sending = 0
        /\ running = FALSE /\ spawning = 0 /\ wpc = "off" /\ wres = "" /\ written = <<>> /\ returned = {}

Boot == ~booted /\ booted' = TRUE /\ UNCHANGED <<cpc, queue, sending, running, spawning, wpc, wres, written, returned>>

\* 命令 m を呼ぶ。送った順に呼ぶ。Sequential なら前の命令が返ってから
Start(m) == /\ cpc[m] = "idle"
            /\ \A k \in 1..(m-1) : IF Sequential THEN cpc[k] = "ret" ELSE cpc[k] # "idle"
            /\ cpc' = [cpc EXCEPT ![m] = "check"]
            /\ UNCHANGED <<booted, queue, sending, running, spawning, wpc, wres, written, returned>>

\* 錠の中で、先に預かった文か送っている文があれば後ろに並べる（700〜710 行）
Check(m) == /\ cpc[m] = "check"
            /\ IF queue # <<>> \/ sending # 0
                  THEN /\ queue' = Append(queue, m) /\ cpc' = [cpc EXCEPT ![m] = "ret"]
                  ELSE /\ queue' = queue /\ cpc' = [cpc EXCEPT ![m] = "deliver"]
            /\ UNCHANGED <<booted, sending, running, spawning, wpc, wres, written, returned>>

\* deliver（711 行。serial の錠の中で gate を読み、Ready なら貼って Enter、388〜400 行）
Deliver(m) == /\ cpc[m] = "deliver"
              /\ IF booted
                    THEN /\ written' = Append(written, m) /\ cpc' = [cpc EXCEPT ![m] = "ret"]
                    ELSE /\ written' = written /\ cpc' = [cpc EXCEPT ![m] = "push"]
              /\ UNCHANGED <<booted, queue, sending, running, spawning, wpc, wres, returned>>

\* Booting: 錠を取り直して預かり、running を立てる。立っていなければ見張りを立てる（714〜722 行）
Push(m) == /\ cpc[m] = "push"
           /\ queue' = Append(queue, m)
           /\ running' = TRUE
           /\ spawning' = IF running THEN spawning ELSE spawning + 1
           /\ cpc' = [cpc EXCEPT ![m] = "ret"]
           /\ UNCHANGED <<booted, sending, wpc, wres, written, returned>>

SpawnThread == /\ spawning > 0 /\ wpc = "off"
               /\ spawning' = spawning - 1 /\ wpc' = "top"
               /\ UNCHANGED <<booted, cpc, queue, sending, running, wres, written, returned>>

\* cancel_queued（728〜730 行）。預かった文を全部返す。送っている文は返さない
Cancel == /\ queue # <<>>
          /\ returned' = returned \cup {queue[k] : k \in 1..Len(queue)}
          /\ queue' = <<>>
          /\ UNCHANGED <<booted, cpc, sending, running, spawning, wpc, wres, written>>

\* 見張りの周の頭（749〜758 行）。空なら running を倒して終わる
WTop == /\ wpc = "top"
        /\ IF queue = <<>>
              THEN /\ running' = FALSE /\ wpc' = "off"
              ELSE /\ running' = running /\ wpc' = "take"
        /\ UNCHANGED <<booted, cpc, queue, sending, spawning, wres, written, returned>>

\* gate を見て（760〜764 行）、Booting なら次の周へ。Ready なら先頭を取り出して sending にする（774〜782 行）。
\* 錠を放した間に取り消されて空なら、何もせず次の周へ（777〜778 行）
WTake == /\ wpc = "take"
         /\ IF booted /\ queue # <<>>
               THEN /\ sending' = Head(queue) /\ queue' = Tail(queue) /\ wpc' = "deliver"
               ELSE /\ sending' = sending /\ queue' = queue /\ wpc' = "top"
         /\ UNCHANGED <<booted, cpc, running, spawning, wres, written, returned>>

\* deliver（783 行）。gate は錠の中で読み直す
WDeliver == /\ wpc = "deliver"
            /\ IF booted
                  THEN /\ written' = Append(written, sending) /\ wres' = "ready"
                  ELSE /\ written' = written /\ wres' = "booting"
            /\ wpc' = "back"
            /\ UNCHANGED <<booted, cpc, queue, sending, running, spawning, returned>>

\* 錠の中で sending を外し、Ready なら済み、そうでなければ先頭に戻す（785〜793 行）
WBack == /\ wpc = "back"
         /\ queue' = IF wres = "ready" THEN queue ELSE <<sending>> \o queue
         /\ sending' = 0 /\ wres' = "" /\ wpc' = "top"
         /\ UNCHANGED <<booted, cpc, running, spawning, written, returned>>

Next == \/ Boot \/ SpawnThread \/ Cancel \/ WTop \/ WTake \/ WDeliver \/ WBack
        \/ \E m \in 1..N : Start(m) \/ Check(m) \/ Deliver(m) \/ Push(m)

Spec == Init /\ [][Next]_vars

InQueue(m) == \E k \in 1..Len(queue) : queue[k] = m
Written(m) == \E k \in 1..Len(written) : written[k] = m

AtMostOnce == \A i, j \in 1..Len(written) : i # j => written[i] # written[j]
NoStrand == queue # <<>> => running
Accounted == \A m \in 1..N : cpc[m] = "ret" =>
               Cardinality({x \in {"w", "q", "s", "r"} :
                  \/ x = "w" /\ Written(m) /\ ~(wpc = "back" /\ sending = m)
                  \/ x = "q" /\ InQueue(m)
                  \/ x = "s" /\ sending = m
                  \/ x = "r" /\ m \in returned}) = 1
InOrder == \A i, j \in 1..Len(written) : i < j => written[i] < written[j]
=============================================================================
