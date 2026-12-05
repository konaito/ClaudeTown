---- MODULE SwitchWatch_Counterexample_TTrace_1796445599 ----
EXTENDS Sequences, SwitchWatch_Counterexample_TEConstants, TLCExt, Toolbox, Naturals, TLC, SwitchWatch_Counterexample

_expression ==
    LET SwitchWatch_Counterexample_TEExpression == INSTANCE SwitchWatch_Counterexample_TEExpression
    IN SwitchWatch_Counterexample_TEExpression!expression
----

_trace ==
    LET SwitchWatch_Counterexample_TETrace == INSTANCE SwitchWatch_Counterexample_TETrace
    IN SwitchWatch_Counterexample_TETrace!trace
----

_inv ==
    ~(
        TLCGet("level") = Len(_TETrace)
        /\
        spawning = (0)
        /\
        running = (TRUE)
        /\
        nreq = (1)
        /\
        bad = (TRUE)
        /\
        applied = ({<<s1, v1>>})
        /\
        pending = ((s1 :> "none"))
        /\
        jobs = ((s1 :> "none"))
        /\
        cancelled = ({<<s1, v1>>})
        /\
        wpc = ("apply")
    )
----

_init ==
    /\ pending = _TETrace[1].pending
    /\ cancelled = _TETrace[1].cancelled
    /\ jobs = _TETrace[1].jobs
    /\ applied = _TETrace[1].applied
    /\ bad = _TETrace[1].bad
    /\ spawning = _TETrace[1].spawning
    /\ wpc = _TETrace[1].wpc
    /\ running = _TETrace[1].running
    /\ nreq = _TETrace[1].nreq
----

_next ==
    /\ \E i,j \in DOMAIN _TETrace:
        /\ \/ /\ j = i + 1
              /\ i = TLCGet("level")
        /\ pending  = _TETrace[i].pending
        /\ pending' = _TETrace[j].pending
        /\ cancelled  = _TETrace[i].cancelled
        /\ cancelled' = _TETrace[j].cancelled
        /\ jobs  = _TETrace[i].jobs
        /\ jobs' = _TETrace[j].jobs
        /\ applied  = _TETrace[i].applied
        /\ applied' = _TETrace[j].applied
        /\ bad  = _TETrace[i].bad
        /\ bad' = _TETrace[j].bad
        /\ spawning  = _TETrace[i].spawning
        /\ spawning' = _TETrace[j].spawning
        /\ wpc  = _TETrace[i].wpc
        /\ wpc' = _TETrace[j].wpc
        /\ running  = _TETrace[i].running
        /\ running' = _TETrace[j].running
        /\ nreq  = _TETrace[i].nreq
        /\ nreq' = _TETrace[j].nreq

\* Uncomment the ASSUME below to write the states of the error trace
\* to the given file in Json format. Note that you can pass any tuple
\* to `JsonSerialize`. For example, a sub-sequence of _TETrace.
    \* ASSUME
    \*     LET J == INSTANCE Json
    \*         IN J!JsonSerialize("SwitchWatch_Counterexample_TTrace_1796445599.json", _TETrace)

=============================================================================

 Note that you can extract this module `SwitchWatch_Counterexample_TEExpression`
  to a dedicated file to reuse `expression` (the module in the 
  dedicated `SwitchWatch_Counterexample_TEExpression.tla` file takes precedence 
  over the module `SwitchWatch_Counterexample_TEExpression` below).

---- MODULE SwitchWatch_Counterexample_TEExpression ----
EXTENDS Sequences, SwitchWatch_Counterexample_TEConstants, TLCExt, Toolbox, Naturals, TLC, SwitchWatch_Counterexample

expression == 
    [
        \* To hide variables of the `SwitchWatch_Counterexample` spec from the error trace,
        \* remove the variables below.  The trace will be written in the order
        \* of the fields of this record.
        pending |-> pending
        ,cancelled |-> cancelled
        ,jobs |-> jobs
        ,applied |-> applied
        ,bad |-> bad
        ,spawning |-> spawning
        ,wpc |-> wpc
        ,running |-> running
        ,nreq |-> nreq
        
        \* Put additional constant-, state-, and action-level expressions here:
        \* ,_stateNumber |-> _TEPosition
        \* ,_pendingUnchanged |-> pending = pending'
        
        \* Format the `pending` variable as Json value.
        \* ,_pendingJson |->
        \*     LET J == INSTANCE Json
        \*     IN J!ToJson(pending)
        
        \* Lastly, you may build expressions over arbitrary sets of states by
        \* leveraging the _TETrace operator.  For example, this is how to
        \* count the number of times a spec variable changed up to the current
        \* state in the trace.
        \* ,_pendingModCount |->
        \*     LET F[s \in DOMAIN _TETrace] ==
        \*         IF s = 1 THEN 0
        \*         ELSE IF _TETrace[s].pending # _TETrace[s-1].pending
        \*             THEN 1 + F[s-1] ELSE F[s-1]
        \*     IN F[_TEPosition - 1]
    ]

=============================================================================



Parsing and semantic processing can take forever if the trace below is long.
 In this case, it is advised to uncomment the module below to deserialize the
 trace from a generated binary file.

\*
\*---- MODULE SwitchWatch_Counterexample_TETrace ----
\*EXTENDS IOUtils, SwitchWatch_Counterexample_TEConstants, TLC, SwitchWatch_Counterexample
\*
\*trace == IODeserialize("SwitchWatch_Counterexample_TTrace_1796445599.bin", TRUE)
\*
\*=============================================================================
\*

---- MODULE SwitchWatch_Counterexample_TETrace ----
EXTENDS SwitchWatch_Counterexample_TEConstants, TLC, SwitchWatch_Counterexample

trace == 
    <<
    ([spawning |-> 0,running |-> FALSE,nreq |-> 0,bad |-> FALSE,applied |-> {},pending |-> (s1 :> "none"),jobs |-> (s1 :> "none"),cancelled |-> {},wpc |-> "off"]),
    ([spawning |-> 1,running |-> TRUE,nreq |-> 1,bad |-> FALSE,applied |-> {},pending |-> (s1 :> v1),jobs |-> (s1 :> "none"),cancelled |-> {},wpc |-> "off"]),
    ([spawning |-> 0,running |-> TRUE,nreq |-> 1,bad |-> FALSE,applied |-> {},pending |-> (s1 :> v1),jobs |-> (s1 :> "none"),cancelled |-> {},wpc |-> "top"]),
    ([spawning |-> 0,running |-> TRUE,nreq |-> 1,bad |-> FALSE,applied |-> {},pending |-> (s1 :> v1),jobs |-> (s1 :> v1),cancelled |-> {},wpc |-> "apply"]),
    ([spawning |-> 0,running |-> TRUE,nreq |-> 1,bad |-> FALSE,applied |-> {},pending |-> (s1 :> "none"),jobs |-> (s1 :> v1),cancelled |-> {<<s1, v1>>},wpc |-> "apply"]),
    ([spawning |-> 0,running |-> TRUE,nreq |-> 1,bad |-> TRUE,applied |-> {<<s1, v1>>},pending |-> (s1 :> "none"),jobs |-> (s1 :> "none"),cancelled |-> {<<s1, v1>>},wpc |-> "apply"])
    >>
----


=============================================================================

---- MODULE SwitchWatch_Counterexample_TEConstants ----
EXTENDS SwitchWatch_Counterexample

CONSTANTS s1, v1

=============================================================================

---- CONFIG SwitchWatch_Counterexample_TTrace_1796445599 ----
CONSTANTS
    Ids = { s1 }
    Vals = { v1 }
    MaxReq = 2
    s1 = s1
    v1 = v1

INVARIANT
    _inv

CHECK_DEADLOCK
    \* CHECK_DEADLOCK off because of PROPERTY or INVARIANT above.
    FALSE

INIT
    _init

NEXT
    _next

CONSTANT
    _TETrace <- _trace

ALIAS
    _expression
=============================================================================
\* Generated on Sat Dec 05 13:40:14 JST 2026