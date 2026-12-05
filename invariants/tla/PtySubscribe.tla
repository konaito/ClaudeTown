---------------------------- MODULE PtySubscribe ----------------------------
\* 端末を開いた画面への送り方（src-tauri/src/pty.rs の subscribe、unsubscribe、read_loop と terminal.rs の term_open、term_close）。
\* 行番号は origin/main 5e5d642。claude の出力は番号 1..C の切れ端で表し、文字の継ぎ目（UTF-8）はここでは見ない（INV-PTY-06 で別に見る）。
\* read_loop（506〜534 行）は台帳の錠の中で、出力の末尾 out に足し、開いている画面があればその画面へ送る。
\* subscribe（665〜675 行）は台帳の錠の中で、size と replay（その時の out）を送ってから、画面を今の世代にする。
\* term_open（terminal.rs 56〜61 行）は TERM_GEN を1つ進めた世代で subscribe し、term_close（64〜68 行）は世代を渡して unsubscribe（678〜685 行）。
\* 画面は A→B→A と素早く切り替えると、古い世代の term_close を新しい term_open の後に呼ぶことがある。
\*
\* 確かめる不変条件
\*   StreamExact  どの世代の画面も、受けたものは size、replay、data の順で、replay と data をつなぐと出力の頭からの続きになり、抜けも重なりも無い
\*   CurrentGets  今の世代の画面は、出力の最後の切れ端まで受けている
\*   NewestKept   最後に開いた世代を閉じていなければ、それが今の画面（古い世代の term_close で新しい画面を外さない）
EXTENDS Naturals, Sequences

CONSTANTS C,   \* 出力の切れ端の数
          G    \* 開く回数

VARIABLES produced,  \* 出した切れ端の数
          out,       \* 持っている出力（切り詰めはここでは見ない。INV-PTY-05 で見る）
          sub,       \* 今の画面の世代（0 は無し）
          gen,       \* TERM_GEN
          chan,      \* 世代ごとに画面が受けたもの
          closed     \* term_close を呼んだ世代

vars == <<produced, out, sub, gen, chan, closed>>

Init == /\ produced = 0 /\ out = <<>> /\ sub = 0 /\ gen = 0
        /\ chan = [g \in 1..G |-> <<>>] /\ closed = {}

\* read_loop の1回（514〜529 行）
Read == /\ produced < C
        /\ produced' = produced + 1
        /\ out' = Append(out, produced + 1)
        /\ chan' = IF sub # 0 THEN [chan EXCEPT ![sub] = Append(@, [k |-> "data", s |-> <<produced + 1>>])] ELSE chan
        /\ UNCHANGED <<sub, gen, closed>>

\* term_open: 世代を進めて subscribe（錠の中で size、replay を送り、sub を替える）
Open == /\ gen < G
        /\ gen' = gen + 1
        /\ chan' = [chan EXCEPT ![gen + 1] = <<[k |-> "size", s |-> <<>>], [k |-> "replay", s |-> out]>>]
        /\ sub' = gen + 1
        /\ UNCHANGED <<produced, out, closed>>

\* term_close(g): その世代が今の画面のときだけ外す
Close(g) == /\ g \in 1..gen /\ g \notin closed
            /\ closed' = closed \cup {g}
            /\ sub' = IF sub = g THEN 0 ELSE sub
            /\ UNCHANGED <<produced, out, gen, chan>>

Next == Read \/ Open \/ \E g \in 1..G : Close(g)
Spec == Init /\ [][Next]_vars

Join(q) == LET F[i \in 0..Len(q)] == IF i = 0 THEN <<>> ELSE F[i - 1] \o q[i].s IN F[Len(q)]
Prefix(n) == [i \in 1..n |-> i]

StreamExact == \A g \in 1..gen :
                 /\ Len(chan[g]) >= 2
                 /\ chan[g][1].k = "size" /\ chan[g][2].k = "replay"
                 /\ \A i \in 3..Len(chan[g]) : chan[g][i].k = "data"
                 /\ Join(chan[g]) = Prefix(Len(Join(chan[g])))
CurrentGets == sub # 0 => Join(chan[sub]) = Prefix(produced)
NewestKept == (gen > 0 /\ gen \notin closed) => sub = gen
=============================================================================
