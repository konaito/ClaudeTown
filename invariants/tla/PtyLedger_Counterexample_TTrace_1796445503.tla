---- MODULE PtyLedger_Counterexample_TTrace_1796445503 ----
EXTENDS Sequences, TLCExt, Toolbox, PtyLedger_Counterexample, Naturals, TLC, PtyLedger_Counterexample_TEConstants

_expression ==
    LET PtyLedger_Counterexample_TEExpression == INSTANCE PtyLedger_Counterexample_TEExpression
    IN PtyLedger_Counterexample_TEExpression!expression
----

_trace ==
    LET PtyLedger_Counterexample_TETrace == INSTANCE PtyLedger_Counterexample_TETrace
    IN PtyLedger_Counterexample_TETrace!trace
----

_inv ==
    ~(
        TLCGet("level") = Len(_TETrace)
        /\
        procs = ({})
        /\
        closing = ({})
        /\
        file = ({a})
        /\
        closedByUser = ({a})
        /\
        pending = ({})
        /\
        ntask = (2)
        /\
        frozen = ({a})
        /\
        used = ({a})
        /\
        shutting = (TRUE)
        /\
        wlock = (0)
        /\
        tasks = (<<[st |-> "done", pend |-> {}, live |-> {a}], [st |-> "done", pend |-> {}, live |-> {}]>>)
    )
----

_init ==
    /\ pending = _TETrace[1].pending
    /\ shutting = _TETrace[1].shutting
    /\ procs = _TETrace[1].procs
    /\ closing = _TETrace[1].closing
    /\ used = _TETrace[1].used
    /\ frozen = _TETrace[1].frozen
    /\ closedByUser = _TETrace[1].closedByUser
    /\ file = _TETrace[1].file
    /\ wlock = _TETrace[1].wlock
    /\ tasks = _TETrace[1].tasks
    /\ ntask = _TETrace[1].ntask
----

_next ==
    /\ \E i,j \in DOMAIN _TETrace:
        /\ \/ /\ j = i + 1
              /\ i = TLCGet("level")
        /\ pending  = _TETrace[i].pending
        /\ pending' = _TETrace[j].pending
        /\ shutting  = _TETrace[i].shutting
        /\ shutting' = _TETrace[j].shutting
        /\ procs  = _TETrace[i].procs
        /\ procs' = _TETrace[j].procs
        /\ closing  = _TETrace[i].closing
        /\ closing' = _TETrace[j].closing
        /\ used  = _TETrace[i].used
        /\ used' = _TETrace[j].used
        /\ frozen  = _TETrace[i].frozen
        /\ frozen' = _TETrace[j].frozen
        /\ closedByUser  = _TETrace[i].closedByUser
        /\ closedByUser' = _TETrace[j].closedByUser
        /\ file  = _TETrace[i].file
        /\ file' = _TETrace[j].file
        /\ wlock  = _TETrace[i].wlock
        /\ wlock' = _TETrace[j].wlock
        /\ tasks  = _TETrace[i].tasks
        /\ tasks' = _TETrace[j].tasks
        /\ ntask  = _TETrace[i].ntask
        /\ ntask' = _TETrace[j].ntask

\* Uncomment the ASSUME below to write the states of the error trace
\* to the given file in Json format. Note that you can pass any tuple
\* to `JsonSerialize`. For example, a sub-sequence of _TETrace.
    \* ASSUME
    \*     LET J == INSTANCE Json
    \*         IN J!JsonSerialize("PtyLedger_Counterexample_TTrace_1796445503.json", _TETrace)

=============================================================================

 Note that you can extract this module `PtyLedger_Counterexample_TEExpression`
  to a dedicated file to reuse `expression` (the module in the 
  dedicated `PtyLedger_Counterexample_TEExpression.tla` file takes precedence 
  over the module `PtyLedger_Counterexample_TEExpression` below).

---- MODULE PtyLedger_Counterexample_TEExpression ----
EXTENDS Sequences, TLCExt, Toolbox, PtyLedger_Counterexample, Naturals, TLC, PtyLedger_Counterexample_TEConstants

expression == 
    [
        \* To hide variables of the `PtyLedger_Counterexample` spec from the error trace,
        \* remove the variables below.  The trace will be written in the order
        \* of the fields of this record.
        pending |-> pending
        ,shutting |-> shutting
        ,procs |-> procs
        ,closing |-> closing
        ,used |-> used
        ,frozen |-> frozen
        ,closedByUser |-> closedByUser
        ,file |-> file
        ,wlock |-> wlock
        ,tasks |-> tasks
        ,ntask |-> ntask
        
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
\*---- MODULE PtyLedger_Counterexample_TETrace ----
\*EXTENDS IOUtils, PtyLedger_Counterexample, TLC, PtyLedger_Counterexample_TEConstants
\*
\*trace == IODeserialize("PtyLedger_Counterexample_TTrace_1796445503.bin", TRUE)
\*
\*=============================================================================
\*

---- MODULE PtyLedger_Counterexample_TETrace ----
EXTENDS PtyLedger_Counterexample, TLC, PtyLedger_Counterexample_TEConstants

trace == 
    <<
    ([procs |-> {},closing |-> {},file |-> {},closedByUser |-> {},pending |-> {},ntask |-> 0,frozen |-> {},used |-> {},shutting |-> FALSE,wlock |-> 0,tasks |-> <<>>]),
    ([procs |-> {a},closing |-> {},file |-> {},closedByUser |-> {},pending |-> {},ntask |-> 1,frozen |-> {},used |-> {a},shutting |-> FALSE,wlock |-> 0,tasks |-> <<[st |-> "wait", pend |-> {}, live |-> {}]>>]),
    ([procs |-> {a},closing |-> {a},file |-> {},closedByUser |-> {a},pending |-> {},ntask |-> 1,frozen |-> {},used |-> {a},shutting |-> FALSE,wlock |-> 0,tasks |-> <<[st |-> "wait", pend |-> {}, live |-> {}]>>]),
    ([procs |-> {a},closing |-> {a},file |-> {},closedByUser |-> {a},pending |-> {},ntask |-> 1,frozen |-> {},used |-> {a},shutting |-> FALSE,wlock |-> 1,tasks |-> <<[st |-> "held", pend |-> {}, live |-> {}]>>]),
    ([procs |-> {a},closing |-> {a},file |-> {},closedByUser |-> {a},pending |-> {},ntask |-> 1,frozen |-> {},used |-> {a},shutting |-> FALSE,wlock |-> 1,tasks |-> <<[st |-> "pend", pend |-> {}, live |-> {}]>>]),
    ([procs |-> {a},closing |-> {a},file |-> {},closedByUser |-> {a},pending |-> {},ntask |-> 1,frozen |-> {},used |-> {a},shutting |-> FALSE,wlock |-> 1,tasks |-> <<[st |-> "snap", pend |-> {}, live |-> {a}]>>]),
    ([procs |-> {a},closing |-> {a},file |-> {a},closedByUser |-> {a},pending |-> {},ntask |-> 1,frozen |-> {},used |-> {a},shutting |-> FALSE,wlock |-> 0,tasks |-> <<[st |-> "done", pend |-> {}, live |-> {a}]>>]),
    ([procs |-> {a},closing |-> {a},file |-> {a},closedByUser |-> {a},pending |-> {},ntask |-> 1,frozen |-> {a},used |-> {a},shutting |-> TRUE,wlock |-> 0,tasks |-> <<[st |-> "done", pend |-> {}, live |-> {a}]>>]),
    ([procs |-> {},closing |-> {},file |-> {a},closedByUser |-> {a},pending |-> {},ntask |-> 2,frozen |-> {a},used |-> {a},shutting |-> TRUE,wlock |-> 0,tasks |-> <<[st |-> "done", pend |-> {}, live |-> {a}], [st |-> "wait", pend |-> {}, live |-> {}]>>]),
    ([procs |-> {},closing |-> {},file |-> {a},closedByUser |-> {a},pending |-> {},ntask |-> 2,frozen |-> {a},used |-> {a},shutting |-> TRUE,wlock |-> 0,tasks |-> <<[st |-> "done", pend |-> {}, live |-> {a}], [st |-> "done", pend |-> {}, live |-> {}]>>])
    >>
----


=============================================================================

---- MODULE PtyLedger_Counterexample_TEConstants ----
EXTENDS PtyLedger_Counterexample

CONSTANTS a

=============================================================================

---- CONFIG PtyLedger_Counterexample_TTrace_1796445503 ----
CONSTANTS
    Ids = { a }
    P0 = { }
    a = a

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
\* Generated on Sat Dec 05 13:38:28 JST 2026