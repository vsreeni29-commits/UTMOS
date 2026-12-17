import type { DemoSpec } from './types';

const LIFECYCLE = `sequenceDiagram
  participant C as Caller
  participant M as async method (state machine)
  participant A as Awaiter / I/O
  C->>M: call GetAsync()
  M->>M: run synchronously to first await
  M->>A: awaiter.IsCompleted? (false)
  M->>A: OnCompleted(continuation)
  M-->>C: return incomplete Task
  A-->>M: I/O completes → continuation scheduled (captured context or thread pool)
  M->>M: MoveNext() resumes after await
  M-->>C: Task completes (result or exception)`;

export const ASYNC_DEMO: DemoSpec = {
  key: 'async-dotnet',
  name: 'Async programming in C#/.NET',
  domain: '.NET',
  conceptType: 'language-feature',
  intendedUse: 'production',
  familiarity: 2,
  targetLevel: 5,
  importance: 4,
  objective: 'Explain and inspect the async state machine, choose correctly between I/O- and CPU-bound approaches, and diagnose async deadlocks and thread-pool starvation in production with dotnet-counters, dotnet-trace and dotnet-dump.',
  levelBand: 'Intermediate → senior',
  effort: { hours: 30, note: '≈ 4 weeks at 60–90 min/day: SharpLab inspection, labs, starvation/deadlock debugging, production diagnostics.' },
  createdDaysAgo: 45,
  prereqKeys: ['threads'],
  relatedKeys: ['http'],
  map: {
    concept: 'Async programming in C#/.NET',
    summary: 'async/await lets methods yield while waiting — usually on I/O — without blocking a thread. The compiler rewrites each async method into a state machine; Tasks represent the eventual result; continuations resume on a captured context or the thread pool.',
    prerequisites: [
      { name: 'Threads & the thread pool', essential: true, why: 'Continuations and Task.Run execute on pool threads.' },
      { name: 'Delegates & lambdas', essential: true, why: 'Continuations are delegates.' },
      { name: 'Exceptions in .NET', essential: true, why: 'Async changes where and how exceptions surface.' },
      { name: 'Blocking vs non-blocking I/O', essential: true, why: 'Explains why async helps I/O-bound work.' },
      { name: 'HTTP', essential: false, why: 'Most production async code calls HTTP services.' },
    ],
    nodes: [
      { name: 'Sync vs async', dimension: 'definition', essential: true, objectives: ['Explain what "asynchronous" does and does not mean'] },
      { name: 'Task & Task<T>', dimension: 'components', essential: true, objectives: ['Explain a Task as a promise of a future result'] },
      { name: 'async/await', dimension: 'control flow', essential: true, objectives: ['Predict execution order around await'] },
      { name: 'Compiler-generated state machine', dimension: 'internal mechanism', essential: true, objectives: ['Inspect and explain the lowered state machine in SharpLab'] },
      { name: 'Task scheduling & the thread pool', dimension: 'internal mechanism', essential: true, objectives: ['Explain where continuations run'] },
      { name: 'I/O-bound vs CPU-bound work', dimension: 'trade-offs', essential: true, objectives: ['Choose between async I/O and Task.Run'] },
      { name: 'SynchronizationContext & ConfigureAwait', dimension: 'internal mechanism', essential: true, objectives: ['Explain context capture and ConfigureAwait(false)'] },
      { name: 'Deadlocks (sync-over-async)', dimension: 'failure modes', essential: true, objectives: ['Reproduce and fix a .Result deadlock'] },
      { name: 'Cancellation', dimension: 'control flow', essential: true, objectives: ['Implement cooperative cancellation with CancellationToken'] },
      { name: 'Exceptions in async code', dimension: 'failure modes', essential: true, objectives: ['Predict how exceptions surface with await vs .Wait()'] },
      { name: 'Thread-pool starvation', dimension: 'performance', essential: true, objectives: ['Recognise starvation from counters'] },
      { name: 'Production debugging', dimension: 'debugging', essential: true, objectives: ['Diagnose stalls with dotnet-counters, dotnet-trace and dotnet-dump'] },
      { name: 'ValueTask', dimension: 'performance', essential: false, objectives: ['Decide when ValueTask is worth it'] },
      { name: 'IAsyncEnumerable', dimension: 'advanced extensions', essential: false, objectives: ['Stream results with await foreach'] },
    ],
    edges: [
      { from: 'Threads & the thread pool', to: 'Task scheduling & the thread pool', type: 'prereq' },
      { from: 'Delegates & lambdas', to: 'async/await', type: 'prereq' },
      { from: 'Task & Task<T>', to: 'async/await', type: 'prereq' },
      { from: 'Sync vs async', to: 'Task & Task<T>', type: 'prereq' },
      { from: 'async/await', to: 'Compiler-generated state machine', type: 'prereq' },
      { from: 'async/await', to: 'SynchronizationContext & ConfigureAwait', type: 'prereq' },
      { from: 'SynchronizationContext & ConfigureAwait', to: 'Deadlocks (sync-over-async)', type: 'prereq' },
      { from: 'Task scheduling & the thread pool', to: 'Thread-pool starvation', type: 'prereq' },
      { from: 'Exceptions in .NET', to: 'Exceptions in async code', type: 'prereq' },
      { from: 'Blocking vs non-blocking I/O', to: 'I/O-bound vs CPU-bound work', type: 'prereq' },
      { from: 'async/await', to: 'Cancellation', type: 'related' },
      { from: 'Thread-pool starvation', to: 'Production debugging', type: 'related' },
      { from: 'Deadlocks (sync-over-async)', to: 'Production debugging', type: 'related' },
      { from: 'Task & Task<T>', to: 'ValueTask', type: 'related' },
      { from: 'async/await', to: 'IAsyncEnumerable', type: 'related' },
    ],
    misconceptions: [
      'async methods always run on a new thread.',
      '`await` blocks the thread until the task completes.',
      'Wrapping I/O calls in Task.Run makes them faster.',
      'ConfigureAwait(false) is required in ASP.NET Core to avoid deadlocks.',
      '`async void` is fine for any fire-and-forget method.',
      '`.Result` is safe if the task has probably finished.',
    ],
    experiments: [
      'Inspect a two-await method in SharpLab and predict the number of states before looking.',
      'Print ManagedThreadId before and after await in a console app; predict whether it changes.',
      'Reproduce a sync-over-async deadlock with a single-threaded SynchronizationContext, then fix it two ways.',
      'Cause thread-pool starvation with blocking calls and watch dotnet-counters (ThreadPool Queue Length, Thread Count).',
    ],
    sources: [
      { title: 'Asynchronous programming with async and await (Microsoft Learn)', url: 'https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/', type: 'docs', authority: 'official' },
      { title: 'Task-based Asynchronous Pattern (TAP) (Microsoft Learn)', url: 'https://learn.microsoft.com/en-us/dotnet/standard/asynchronous-programming-patterns/task-based-asynchronous-pattern-tap', type: 'docs', authority: 'official' },
      { title: 'How Async/Await Really Works in C# (.NET Blog)', url: 'https://devblogs.microsoft.com/dotnet/how-async-await-really-works/', type: 'article', authority: 'official' },
      { title: 'ConfigureAwait FAQ (.NET Blog)', url: 'https://devblogs.microsoft.com/dotnet/configureawait-faq/', type: 'article', authority: 'official' },
      { title: 'dotnet-counters (Microsoft Learn)', url: 'https://learn.microsoft.com/en-us/dotnet/core/diagnostics/dotnet-counters', type: 'docs', authority: 'official' },
      { title: 'SharpLab', url: 'https://sharplab.io', type: 'tool', authority: 'community' },
    ],
  },
  diagnostic: [
    { prompt: 'What is the .NET thread pool?', options: ['A pool of reusable worker threads that run queued work items', 'One dedicated thread per async method', 'The operating-system scheduler', 'A garbage-collector feature'], correctIndex: 0, probes: 'prerequisite', prereq: 'Threads & the thread pool', explanation: 'Continuations and Task.Run work items run on pool threads.' },
    { prompt: 'What does `await` do when the awaited task is not yet complete?', options: ['Blocks the current thread until it completes', 'Registers a continuation and returns to the caller, freeing the thread', 'Starts a new thread', 'Throws an exception'], correctIndex: 1, probes: 'misconception', explanation: 'await yields; it does not block.' },
    { prompt: 'In an ASP.NET Core handler, wrapping an I/O-bound HTTP call in Task.Run…', options: ['Makes it faster', 'Uses an extra pool thread for no benefit', 'Is required for async', 'Prevents deadlocks'], correctIndex: 1, probes: 'misconception', explanation: 'Async I/O needs no thread while waiting.' },
    { prompt: 'A UI event handler calls `.Result` on an incomplete task whose continuation needs the UI thread. Result?', options: ['Deadlock', 'Faster completion', 'Always an AggregateException', 'Nothing unusual'], correctIndex: 0, probes: 'core', explanation: 'Classic sync-over-async deadlock.' },
    { prompt: 'Where does an exception thrown inside an `async Task` method surface?', options: ['Immediately at the call site', 'When the task is awaited (or .Wait/.Result is called)', 'Never', 'Only in the finalizer'], correctIndex: 1, probes: 'prerequisite', prereq: 'Exceptions in .NET', explanation: 'It is stored on the Task.' },
    { prompt: 'What does a CancellationToken do by itself?', options: ['Kills the thread', 'Signals a request that code must observe cooperatively', 'Aborts I/O automatically', 'Nothing at all'], correctIndex: 1, probes: 'core', explanation: 'Cancellation in .NET is cooperative.' },
  ],
  stagePlans: {
    1: { activities: ['Write what problem async solves: waiting without holding a thread', 'Primary source: Microsoft Learn async docs + "How Async/Await Really Works"', 'Note your .NET version (e.g. `dotnet --version`) — behaviour differs across frameworks'] },
    3: { activities: ['Analogy: a restaurant with few waiters taking orders while the kitchen cooks; write where it breaks (CPU-bound work)', 'Explain to a junior why await is not "run in background"'] },
    4: { activities: ['Socratic: why can a single thread serve thousands of concurrent requests with async I/O?', 'Derive why a UI app deadlocks on .Result but a console app does not', 'Write the causal chain: call → first await → return Task → completion → continuation'] },
    5: { activities: ['Draw the async method lifecycle as a sequence diagram', 'Open SharpLab, paste a two-await method, and annotate the lowered MoveNext states'] },
    6: { activities: ['Read "How Async/Await Really Works" sections on state machines and awaiters; closed-book summary', 'Read the ConfigureAwait FAQ; summarise when to use ConfigureAwait(false)', 'Read the dotnet-counters docs; list the thread-pool counters'] },
    7: { activities: ['Predict-then-run the output-order exercise', 'Print thread IDs around await in console vs WinForms/WPF apps; predict first', 'Inspect the state machine in SharpLab; count states before looking'], lab: 'Tools: SharpLab, a console app, a small WinForms/WPF or custom SynchronizationContext harness.' },
    8: { activities: ['Implement an async retry helper with exponential backoff, jitter and cancellation — AI completions off', 'Write xUnit/NUnit tests: success, retry exhaustion, cancellation mid-delay'] },
    9: { activities: ['Inject sync-over-async (.Result) into a hot path; diagnose starvation with dotnet-counters within 30 min', 'Capture a dump with dotnet-dump and find blocked threads (clrstack / threads)', 'Measure p95 latency before and after the fix'] },
    10: { activities: ['Without notes: explain the state machine, context capture, the .Result deadlock and thread-pool starvation'] },
    11: { activities: ['Take the async assessment after rating confidence', 'Practical (AI-free): fix a provided deadlock two different ways and explain each'] },
    12: { activities: ['Review async cards; re-implement WithTimeout from memory every few weeks'] },
    13: { activities: ['Audit a real service for sync-over-async and async void; write an ADR on the remediation plan with alternatives'] },
  },
  cards: [
    { type: 'explain', front: 'What happens when an async method reaches `await` on an incomplete task?', back: 'The state machine records its state, registers a continuation with the awaiter, and returns an incomplete Task to the caller — the thread is freed. When the operation completes, the continuation calls MoveNext to resume (on the captured context if there is one).', importance: 5 },
    { type: 'qa', front: 'I/O-bound vs CPU-bound: when should you use Task.Run?', back: 'I/O-bound: call async APIs directly — no thread is needed while waiting. CPU-bound: Task.Run to offload work from a thread that must stay responsive (e.g. UI). Avoid Task.Run in ASP.NET Core handlers; it only moves work to another pool thread.', importance: 5 },
    { type: 'debug', front: 'A WinForms button handler calls `GetDataAsync().Result` and the app freezes. Why?', back: 'The UI thread blocks on .Result. GetDataAsync captured the UI SynchronizationContext, so its continuation needs the UI thread — which is blocked. Deadlock. Fix: await all the way up (async event handler), or ConfigureAwait(false) inside library code.', importance: 5 },
    { type: 'qa', front: 'What does ConfigureAwait(false) change?', back: 'The continuation does not need to resume on the captured SynchronizationContext/TaskScheduler and may run on a thread-pool thread. Recommended in general-purpose library code. ASP.NET Core has no SynchronizationContext, so it is harmless there but not required to avoid deadlocks.', importance: 4 },
    { type: 'predict', front: 'Console app: print ManagedThreadId, `await Task.Delay(100)`, print again. Same ID?', back: 'Not guaranteed. A console app has no SynchronizationContext, so the continuation runs on a thread-pool thread — often a different one.', importance: 4 },
    { type: 'qa', front: 'Why avoid `async void`?', back: 'Callers cannot await it or observe completion, and exceptions are raised on the SynchronizationContext (often crashing the process). Use it only for event handlers.', importance: 4 },
    { type: 'qa', front: 'What is thread-pool starvation and how do you spot it?', back: 'Pool threads are blocked (sync-over-async, long blocking calls), so queued work waits while the pool slowly injects threads. Symptoms: rising latency with low CPU; dotnet-counters shows ThreadPool Queue Length and Thread Count climbing.', importance: 4 },
    { type: 'diagram', front: 'Reconstruct the async method lifecycle diagram (call → first await → return Task → continuation → completion).', back: LIFECYCLE, importance: 4 },
    { type: 'qa', front: 'Task vs ValueTask: when is ValueTask worth it?', back: 'On hot paths that usually complete synchronously (e.g. cached results) to avoid allocating a Task. A ValueTask must not be awaited twice or concurrently.', importance: 2 },
    { type: 'explain', front: 'How does cooperative cancellation work with CancellationToken?', back: 'A CancellationTokenSource signals. Code checks IsCancellationRequested / ThrowIfCancellationRequested, or passes the token to APIs that observe it. Cancellation surfaces as OperationCanceledException.', importance: 4 },
    { type: 'implement', front: 'Drill (10 min): write `WithTimeout<T>(Task<T> task, TimeSpan timeout, CancellationToken ct)` from memory.', back: 'Create a linked CTS; delay = Task.Delay(timeout, cts.Token); winner = await Task.WhenAny(task, delay); if winner == delay → throw TimeoutException; else cancel the delay and return await task (propagates the task’s own exception).', importance: 3 },
    { type: 'qa', front: 'A Task faulted. What do `await` and `.Wait()` throw?', back: 'await rethrows the first inner exception directly; .Wait() and .Result throw an AggregateException wrapping all of them.', importance: 4 },
  ],
  exercises: [
    {
      rung: 2,
      title: 'Predict the output order',
      prompt: 'Predict the exact output of this top-level program, then run it.',
      workedExample: 'Worked example: `async Task F() { Console.Write(1); await Task.Yield(); Console.Write(2); }` called as `var t = F(); Console.Write(3); await t;` prints 1 3 2 — F runs synchronously until its first await, then returns to the caller.',
      starter: `Console.WriteLine("A");
var t = DoAsync();
Console.WriteLine("C");
await t;
Console.WriteLine("E");

async Task DoAsync()
{
    Console.WriteLine("B");
    await Task.Delay(50);
    Console.WriteLine("D");
}`,
      predictionPrompt: 'Exact output, one letter per line?',
      expectedOutput: 'A, B, C, D, E — DoAsync runs synchronously until its first await (prints B), returns an incomplete Task, the caller prints C, then awaits; D prints when the delay completes, then E.',
      hints: [
        'Which thread runs DoAsync before its first await?',
        'An async method runs synchronously until the first await of an incomplete task.',
        'At `await Task.Delay(50)` the method returns an incomplete Task to its caller, which continues.',
        'Trace: print A → call DoAsync → print B → hit await → return → print C → await t → (50 ms) print D → task completes → print E.',
        'Output: A B C D E (one per line).',
      ],
      timeBoxMin: 10,
    },
    {
      rung: 3,
      title: 'Add cooperative cancellation to a polling loop',
      prompt: 'Modify `PollAsync` so it accepts a CancellationToken, stops promptly (even mid-delay) when cancelled, and lets OperationCanceledException propagate. Write a test that cancels after 200 ms.',
      starter: `public static async Task PollAsync(Func<Task<bool>> check)
{
    while (true)
    {
        if (await check()) return;
        await Task.Delay(TimeSpan.FromSeconds(5));
    }
}`,
      hints: [
        'Where is the method spending most of its time while waiting?',
        'Cooperative cancellation: CancellationToken passed to the APIs that wait.',
        'Pass the token to Task.Delay so the delay is cancelled immediately; check the token between iterations.',
        'PollAsync(check, ct) { while (true) { ct.ThrowIfCancellationRequested(); if (await check()) return; await Task.Delay(5s, ct); } }',
        'Add `CancellationToken ct` parameter; call `ct.ThrowIfCancellationRequested()` at loop start and `await Task.Delay(TimeSpan.FromSeconds(5), ct)`. Test: `var cts = new CancellationTokenSource(200); await Assert.ThrowsAnyAsync<OperationCanceledException>(() => PollAsync(() => Task.FromResult(false), cts.Token));`',
      ],
      timeBoxMin: 30,
    },
    {
      rung: 7,
      title: 'Diagnose a production stall (debug unaided)',
      prompt: 'An ASP.NET Core API’s p95 latency climbs from 40 ms to 9 s under load while CPU stays at 15%. Requests eventually succeed. Using only the symptoms, dotnet-counters and a dump (`dotnet-dump analyze` → `threads`, `clrstack`), find the root cause within 45 minutes and write it up in the debugging journal.',
      hints: [
        'What resource could be exhausted if CPU is low but work is waiting?',
        'Thread-pool starvation.',
        'Look for many pool threads blocked in synchronous waits on tasks (Wait/Result/GetAwaiter().GetResult()) and a growing ThreadPool Queue Length.',
        'dotnet-counters monitor -p <pid> System.Runtime → watch threadpool-queue-length & threadpool-thread-count; dotnet-dump collect → analyze → clrstack -all → search for Task.Wait / .Result frames.',
        'Root cause: a sync-over-async `.Result` on an HttpClient call in a middleware blocks pool threads; the pool injects threads slowly, so queued requests wait. Fix: make the middleware async and await the call.',
      ],
      timeBoxMin: 45,
    },
  ],
  assessment: {
    title: 'Async C#/.NET assessment',
    passMark: 0.8,
    practical: { title: 'Fix the deadlock (AI-free)', prompt: 'Given a WinForms handler that deadlocks on .Result, fix it in two different ways (async all the way; ConfigureAwait(false) in the library), and write one paragraph comparing the trade-offs.', timeBoxMin: 45 },
    questions: [
      { prompt: 'Why can one thread serve many concurrent I/O-bound requests with async/await?', options: ['Threads are not held while waiting for I/O; continuations run when I/O completes', 'Async creates one thread per request', 'The CPU runs requests in parallel automatically', 'Await makes I/O faster'], correctIndex: 0, errorType: 'conceptual', explanation: 'Async I/O releases the thread during the wait.' },
      { prompt: 'What does the compiler generate for an async method?', options: ['A state machine with MoveNext that resumes after each await', 'A new thread per await', 'A lock around the method body', 'A synchronous copy of the method'], correctIndex: 0, errorType: 'conceptual', explanation: 'See it in SharpLab.' },
      { prompt: 'Library code awaits an HttpClient call and is consumed by WinForms apps that sometimes call .Result. The minimal library-side mitigation is…', options: ['ConfigureAwait(false) on its awaits', 'Task.Run around each await', 'async void methods', 'Thread.Sleep before awaiting'], correctIndex: 0, errorType: 'implementation', explanation: 'The continuation no longer needs the UI context.' },
      { prompt: 'You need to cancel a 5-second Task.Delay promptly. You should…', options: ['Pass the CancellationToken to Task.Delay', 'Check the token after the delay', 'Call Thread.Abort', 'Dispose the Task'], correctIndex: 0, errorType: 'implementation', explanation: 'Delay observes the token and completes as cancelled.' },
      { prompt: 'Which counter most directly shows thread-pool starvation?', options: ['ThreadPool Queue Length', 'GC Heap Size', 'Exception Count', 'Working Set'], correctIndex: 0, errorType: 'retention', explanation: 'Queued work items waiting for a thread.' },
      { prompt: 'What does `.Wait()` throw when the task faulted?', options: ['AggregateException', 'The first inner exception directly', 'Nothing', 'TaskCanceledException always'], correctIndex: 0, errorType: 'retention', explanation: 'await unwraps; Wait/Result wrap.' },
    ],
  },
  progress: {
    stagesComplete: [0, 1, 2, 3, 4, 5, 6, 7],
    stageInProgress: 8,
    diagnosticAnswers: [0, 1, 1, 0, 1, 1],
    timeInvested: 640,
    artifacts: [
      { stage: 1, kind: 'note', title: 'Discovery note', content: 'Async solves waiting without holding a thread. Primary: Microsoft Learn async docs; deep dive: "How Async/Await Really Works". Working on .NET 8.' },
      { stage: 3, kind: 'note', title: 'Intuition: waiters and kitchen', content: 'Waiters (threads) take orders and return to the floor while the kitchen (I/O) cooks. Breaks for CPU-bound work: if the waiter must cook, they are busy regardless.' },
      { stage: 4, kind: 'note', title: 'First principles: why .Result deadlocks on UI', content: '1. await captures SynchronizationContext. 2. UI context = one thread. 3. .Result blocks that thread. 4. Continuation queued to the same thread → never runs → deadlock.' },
      { stage: 5, kind: 'diagram', title: 'Async lifecycle', content: LIFECYCLE },
      { stage: 6, kind: 'note', title: 'Study notes: ConfigureAwait FAQ', content: 'Closed-book summary: ConfigureAwait(false) skips context capture; use in libraries; app-level code that needs UI must not use it before touching UI.' },
      { stage: 7, kind: 'experiment', title: 'Thread IDs around await', content: 'Hypothesis: console continuation changes thread. Prediction: different ID. Result: 1 → 7. Explanation: no SynchronizationContext → pool thread.' },
    ],
    evidence: [
      { type: 'quiz', daysAgo: 30, score: 0.85, passed: true, confidenceBefore: 5, source: 'assessment', notes: 'Recognition quiz (17/20). Overconfident: rated 5/5.' },
      { type: 'teachback', daysAgo: 18, score: 0.8, passed: true, notesUsed: false, rubric: { accuracy: 3, mechanism: 4, completeness: 3, clarity: 3, misconceptions: 3 }, source: 'teachback', notes: 'Teach-back on the state machine and context capture.' },
      { type: 'lab', daysAgo: 7, score: 1, passed: true, hintMax: 2, source: 'exercise', exerciseIndex: 1, notes: 'Added cooperative cancellation to the polling loop with hint H2.' },
    ],
    reviewedCards: 10,
    journal: [
      {
        template: 'debugging-journal',
        daysAgo: 7,
        fields: {
          symptom: 'Test hangs for 5 s after cancellation is requested.',
          hypotheses: '1. Token not passed to Task.Delay. 2. Exception swallowed.',
          evidence: 'Breakpoint shows loop stuck in Delay; token signalled.',
          rootCause: 'Task.Delay did not observe the token.',
          fix: 'Pass ct to Task.Delay; ThrowIfCancellationRequested at loop start.',
          lesson: 'Cancellation is only as prompt as the slowest wait that ignores the token.',
          timeBox: '30 min / 18 min taken',
        },
      },
    ],
  },
};
