---- MODULE ComposerQueue_Counterexample_TTrace_1796445659 ----
EXTENDS Sequences, TLCExt, ComposerQueue_Counterexample, Toolbox, Naturals, TLC

_expression ==
    LET ComposerQueue_Counterexample_TEExpression == INSTANCE ComposerQueue_Counterexample_TEExpression
    IN ComposerQueue_Counterexample_TEExpression!expression
----

_trace ==
    LET ComposerQueue_Counterexample_TETrace == INSTANCE ComposerQueue_Counterexample_TETrace
    IN ComposerQueue_Counterexample_TETrace!trace
----

_inv ==
    ~(
        TLCGet("level") = Len(_TETrace)
        /\
        spawning = (0)
        /\
        running = (FALSE)
        /\
        cpc = (<<"ret", "ret">>)
        /\
        sending = (0)
        /\
        booted = (TRUE)
        /\
        wpc = ("off")
        /\
        written = (<<2, 1>>)
        /\
        returned = ({})
        /\
        wres = ("")
        /\
        queue = (<<>>)
    )
----

_init ==
    /\ returned = _TETrace[1].returned
    /\ booted = _TETrace[1].booted
    /\ spawning = _TETrace[1].spawning
    /\ wpc = _TETrace[1].wpc
    /\ wres = _TETrace[1].wres
    /\ sending = _TETrace[1].sending
    /\ running = _TETrace[1].running
    /\ written = _TETrace[1].written
    /\ cpc = _TETrace[1].cpc
    /\ queue = _TETrace[1].queue
----

_next ==
    /\ \E i,j \in DOMAIN _TETrace:
        /\ \/ /\ j = i + 1
              /\ i = TLCGet("level")
        /\ returned  = _TETrace[i].returned
        /\ returned' = _TETrace[j].returned
        /\ booted  = _TETrace[i].booted
        /\ booted' = _TETrace[j].booted
        /\ spawning  = _TETrace[i].spawning
        /\ spawning' = _TETrace[j].spawning
        /\ wpc  = _TETrace[i].wpc
        /\ wpc' = _TETrace[j].wpc
        /\ wres  = _TETrace[i].wres
        /\ wres' = _TETrace[j].wres
        /\ sending  = _TETrace[i].sending
        /\ sending' = _TETrace[j].sending
        /\ running  = _TETrace[i].running
        /\ running' = _TETrace[j].running
        /\ written  = _TETrace[i].written
        /\ written' = _TETrace[j].written
        /\ cpc  = _TETrace[i].cpc
        /\ cpc' = _TETrace[j].cpc
        /\ queue  = _TETrace[i].queue
        /\ queue' = _TETrace[j].queue

\* Uncomment the ASSUME below to write the states of the error trace
\* to the given file in Json format. Note that you can pass any tuple
\* to `JsonSerialize`. For example, a sub-sequence of _TETrace.
    \* ASSUME
    \*     LET J == INSTANCE Json
    \*         IN J!JsonSerialize("ComposerQueue_Counterexample_TTrace_1796445659.json", _TETrace)

=============================================================================

 Note that you can extract this module `ComposerQueue_Counterexample_TEExpression`
  to a dedicated file to reuse `expression` (the module in the 
  dedicated `ComposerQueue_Counterexample_TEExpression.tla` file takes precedence 
  over the module `ComposerQueue_Counterexample_TEExpression` below).

---- MODULE ComposerQueue_Counterexample_TEExpression ----
EXTENDS Sequences, TLCExt, ComposerQueue_Counterexample, Toolbox, Naturals, TLC

expression == 
    [
        \* To hide variables of the `ComposerQueue_Counterexample` spec from the error trace,
        \* remove the variables below.  The trace will be written in the order
        \* of the fields of this record.
        returned |-> returned
        ,booted |-> booted
        ,spawning |-> spawning
        ,wpc |-> wpc
        ,wres |-> wres
        ,sending |-> sending
        ,running |-> running
        ,written |-> written
        ,cpc |-> cpc
        ,queue |-> queue
        
        \* Put additional constant-, state-, and action-level expressions here:
        \* ,_stateNumber |-> _TEPosition
        \* ,_returnedUnchanged |-> returned = returned'
        
        \* Format the `returned` variable as Json value.
        \* ,_returnedJson |->
        \*     LET J == INSTANCE Json
        \*     IN J!ToJson(returned)
        
        \* Lastly, you may build expressions over arbitrary sets of states by
        \* leveraging the _TETrace operator.  For example, this is how to
        \* count the number of times a spec variable changed up to the current
        \* state in the trace.
        \* ,_returnedModCount |->
        \*     LET F[s \in DOMAIN _TETrace] ==
        \*         IF s = 1 THEN 0
        \*         ELSE IF _TETrace[s].returned # _TETrace[s-1].returned
        \*             THEN 1 + F[s-1] ELSE F[s-1]
        \*     IN F[_TEPosition - 1]
    ]

=============================================================================



Parsing and semantic processing can take forever if the trace below is long.
 In this case, it is advised to uncomment the module below to deserialize the
 trace from a generated binary file.

\*
\*---- MODULE ComposerQueue_Counterexample_TETrace ----
\*EXTENDS IOUtils, ComposerQueue_Counterexample, TLC
\*
\*trace == IODeserialize("ComposerQueue_Counterexample_TTrace_1796445659.bin", TRUE)
\*
\*=============================================================================
\*

---- MODULE ComposerQueue_Counterexample_TETrace ----
EXTENDS ComposerQueue_Counterexample, TLC

trace == 
    <<
    ([spawning |-> 0,running |-> FALSE,cpc |-> <<"idle", "idle">>,sending |-> 0,booted |-> FALSE,wpc |-> "off",written |-> <<>>,returned |-> {},wres |-> "",queue |-> <<>>]),
    ([spawning |-> 0,running |-> FALSE,cpc |-> <<"idle", "idle">>,sending |-> 0,booted |-> TRUE,wpc |-> "off",written |-> <<>>,returned |-> {},wres |-> "",queue |-> <<>>]),
    ([spawning |-> 0,running |-> FALSE,cpc |-> <<"check", "idle">>,sending |-> 0,booted |-> TRUE,wpc |-> "off",written |-> <<>>,returned |-> {},wres |-> "",queue |-> <<>>]),
    ([spawning |-> 0,running |-> FALSE,cpc |-> <<"check", "check">>,sending |-> 0,booted |-> TRUE,wpc |-> "off",written |-> <<>>,returned |-> {},wres |-> "",queue |-> <<>>]),
    ([spawning |-> 0,running |-> FALSE,cpc |-> <<"deliver", "check">>,sending |-> 0,booted |-> TRUE,wpc |-> "off",written |-> <<>>,returned |-> {},wres |-> "",queue |-> <<>>]),
    ([spawning |-> 0,running |-> FALSE,cpc |-> <<"deliver", "deliver">>,sending |-> 0,booted |-> TRUE,wpc |-> "off",written |-> <<>>,returned |-> {},wres |-> "",queue |-> <<>>]),
    ([spawning |-> 0,running |-> FALSE,cpc |-> <<"deliver", "ret">>,sending |-> 0,booted |-> TRUE,wpc |-> "off",written |-> <<2>>,returned |-> {},wres |-> "",queue |-> <<>>]),
    ([spawning |-> 0,running |-> FALSE,cpc |-> <<"ret", "ret">>,sending |-> 0,booted |-> TRUE,wpc |-> "off",written |-> <<2, 1>>,returned |-> {},wres |-> "",queue |-> <<>>])
    >>
----


=============================================================================

---- CONFIG ComposerQueue_Counterexample_TTrace_1796445659 ----
CONSTANTS
    N = 2
    Sequential = FALSE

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
\* Generated on Sat Dec 05 13:41:04 JST 2026