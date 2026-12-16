import type { DemoSpec } from './types';

const RAFT = `stateDiagram-v2
  [*] --> Follower
  Follower --> Candidate: election timeout (no heartbeat)
  Candidate --> Candidate: split vote → new term, retry
  Candidate --> Leader: votes from a majority
  Candidate --> Follower: sees higher term / current leader
  Leader --> Follower: sees higher term`;

export const DISTRIBUTED_DEMO: DemoSpec = {
  key: 'distributed',
  name: 'Distributed systems architecture',
  domain: 'Distributed systems',
  conceptType: 'architecture',
  intendedUse: 'architecture',
  familiarity: 2,
  targetLevel: 6,
  importance: 5,
  objective: 'Make and defend architecture decisions about consistency, replication, partitioning, messaging and resilience — and verify them with Docker-based failure-injection labs.',
  levelBand: 'Senior → architect',
  effort: { hours: 60, note: '≈ 8–10 weeks at 60–90 min/day: theory, Docker labs with partitions and killed nodes, an idempotent consumer project and ADRs.' },
  createdDaysAgo: 21,
  prereqKeys: ['http', 'queues'],
  relatedKeys: ['async-dotnet'],
  map: {
    concept: 'Distributed systems architecture',
    summary: 'Distributed systems coordinate independent machines that fail independently and communicate over unreliable networks. Architecture here is choosing consistency, replication, partitioning, messaging and resilience trade-offs — and proving them under failure.',
    prerequisites: [
      { name: 'HTTP', essential: true, why: 'Most service-to-service communication is HTTP/gRPC.' },
      { name: 'Networking fundamentals', essential: true, why: 'Latency, loss and partitions are network properties.' },
      { name: 'Message queues', essential: true, why: 'Asynchronous messaging and delivery guarantees.' },
      { name: 'Databases & transactions', essential: true, why: 'Consistency and atomicity start in a single database.' },
      { name: 'Async programming', essential: false, why: 'Implementing clients and consumers efficiently.' },
    ],
    nodes: [
      { name: 'Failure models', dimension: 'failure modes', essential: true, objectives: ['Distinguish crash, omission and Byzantine failures'] },
      { name: 'Network partitions', dimension: 'failure modes', essential: true, objectives: ['Predict system behaviour on each side of a partition'] },
      { name: 'Time & ordering', dimension: 'first principles', essential: true, objectives: ['Explain why wall clocks cannot order events; apply Lamport clocks'] },
      { name: 'Consistency models', dimension: 'trade-offs', essential: true, objectives: ['Compare linearizability, causal and eventual consistency'] },
      { name: 'CAP & PACELC', dimension: 'trade-offs', essential: true, objectives: ['State precisely what CAP does and does not claim'] },
      { name: 'Replication', dimension: 'components', essential: true, objectives: ['Compare leader-based, multi-leader and leaderless replication'] },
      { name: 'Partitioning / sharding', dimension: 'scalability', essential: true, objectives: ['Choose a partition key and handle hot spots'] },
      { name: 'Consensus (Raft)', dimension: 'algorithms', essential: true, objectives: ['Explain leader election, log replication and quorums'] },
      { name: 'Messaging & delivery guarantees', dimension: 'protocols & standards', essential: true, objectives: ['Explain at-most/at-least/effectively-once'] },
      { name: 'Idempotency', dimension: 'best practices', essential: true, objectives: ['Implement an idempotent consumer'] },
      { name: 'Distributed transactions & sagas', dimension: 'alternatives', essential: true, objectives: ['Compare 2PC with sagas and compensations'] },
      { name: 'Resilience patterns', dimension: 'best practices', essential: true, objectives: ['Apply timeouts, retries with backoff + jitter, circuit breakers, bulkheads'] },
      { name: 'Observability', dimension: 'production concerns', essential: true, objectives: ['Trace a request across services; define SLOs'] },
      { name: 'Leader election & leases', dimension: 'advanced extensions', essential: false, objectives: ['Explain fencing tokens'] },
      { name: 'CRDTs', dimension: 'advanced extensions', essential: false, objectives: ['Explain convergence without coordination'] },
    ],
    edges: [
      { from: 'Networking fundamentals', to: 'Network partitions', type: 'prereq' },
      { from: 'Failure models', to: 'Network partitions', type: 'prereq' },
      { from: 'Network partitions', to: 'CAP & PACELC', type: 'prereq' },
      { from: 'Consistency models', to: 'CAP & PACELC', type: 'prereq' },
      { from: 'Time & ordering', to: 'Consistency models', type: 'prereq' },
      { from: 'Replication', to: 'Consistency models', type: 'related' },
      { from: 'Replication', to: 'Consensus (Raft)', type: 'prereq' },
      { from: 'Failure models', to: 'Consensus (Raft)', type: 'prereq' },
      { from: 'Message queues', to: 'Messaging & delivery guarantees', type: 'prereq' },
      { from: 'Messaging & delivery guarantees', to: 'Idempotency', type: 'prereq' },
      { from: 'Idempotency', to: 'Distributed transactions & sagas', type: 'prereq' },
      { from: 'Databases & transactions', to: 'Distributed transactions & sagas', type: 'prereq' },
      { from: 'HTTP', to: 'Resilience patterns', type: 'prereq' },
      { from: 'Resilience patterns', to: 'Observability', type: 'related' },
      { from: 'Consensus (Raft)', to: 'Leader election & leases', type: 'related' },
      { from: 'Consistency models', to: 'CRDTs', type: 'related' },
      { from: 'Partitioning / sharding', to: 'Replication', type: 'related' },
    ],
    misconceptions: [
      'A message broker can guarantee exactly-once processing end to end by itself.',
      'CAP means you permanently pick two of three properties at design time.',
      'Wall-clock timestamps can order events across machines.',
      'Retries are always safe.',
      'Two-phase commit is the standard way to do transactions across microservices.',
      'Eventual consistency means the data is usually wrong.',
    ],
    experiments: [
      'Run a 3-node etcd cluster in Docker, kill the leader, and predict how long until writes succeed again.',
      'Partition one node with `docker network disconnect` and observe reads and writes on each side.',
      'Send duplicate messages to a consumer and verify idempotency with a processed-messages table.',
      'Inject latency with `tc netem` and watch retries without backoff amplify load.',
    ],
    sources: [
      { title: 'Designing Data-Intensive Applications (Kleppmann)', url: 'https://dataintensive.net', type: 'book', authority: 'textbook' },
      { title: 'In Search of an Understandable Consensus Algorithm (Raft)', url: 'https://raft.github.io/raft.pdf', type: 'paper', authority: 'spec' },
      { title: 'Raft consensus — visualisation and resources', url: 'https://raft.github.io', type: 'reference', authority: 'official' },
      { title: 'MIT 6.5840 Distributed Systems (course)', url: 'https://pdos.csail.mit.edu/6.824/', type: 'course', authority: 'course' },
      { title: 'Jepsen analyses', url: 'https://jepsen.io', type: 'analysis', authority: 'community' },
      { title: 'Time, Clocks, and the Ordering of Events in a Distributed System (Lamport, 1978)', url: null, type: 'paper', authority: 'unverified' },
    ],
  },
  diagnostic: [
    { prompt: 'At-least-once delivery means…', options: ['Each message is delivered one or more times; duplicates are possible', 'Exactly once', 'At most once', 'In order'], correctIndex: 0, probes: 'prerequisite', prereq: 'Message queues', explanation: 'Redelivery after failures creates duplicates.' },
    { prompt: 'CAP’s trade-off applies…', options: ['Always — pick any two of three', 'During a network partition: choose consistency or availability', 'Only to SQL databases', 'Only to caches'], correctIndex: 1, probes: 'misconception', explanation: 'Without a partition you can have both C and A; PACELC adds the latency trade-off.' },
    { prompt: 'Can you order events across servers by their wall-clock timestamps?', options: ['Yes, NTP makes it exact', 'Not reliably — clocks drift and skew; use logical clocks or a single ordering authority', 'Only within one data centre', 'Yes, if all servers use UTC'], correctIndex: 1, probes: 'misconception', explanation: 'Clock skew can invert causality.' },
    { prompt: 'An idempotent consumer…', options: ['Produces the same effect whether a message is processed once or many times', 'Never receives duplicates', 'Processes messages in parallel', 'Rejects retries'], correctIndex: 0, probes: 'core', explanation: 'Idempotency makes at-least-once safe.' },
    { prompt: 'Atomicity in a database transaction means…', options: ['All of its writes happen or none do', 'It runs fast', 'It is isolated from others', 'It survives crashes'], correctIndex: 0, probes: 'prerequisite', prereq: 'Databases & transactions', explanation: 'A in ACID.' },
    { prompt: 'Why does Raft require a majority quorum?', options: ['Any two majorities overlap, so a new leader always has every committed entry', 'It is faster', 'To avoid elections entirely', 'To encrypt the log'], correctIndex: 0, probes: 'core', explanation: 'Quorum intersection preserves committed data.' },
  ],
  stagePlans: {
    1: { activities: ['Write what makes a system "distributed": independent failure + unreliable communication', 'Primary source: Designing Data-Intensive Applications; Raft paper for consensus', 'Pick one decision you face at work that this should inform'] },
    2: { activities: ['Review the map; Message queues is below Level 2 — bring it up first', 'Keep leases and CRDTs collapsed for now'] },
    3: { activities: ['Analogy: a group chat with unreliable delivery; write where it breaks (no global clock, partial failure)', 'Explain to a junior why "just retry" can double-charge a customer'] },
    4: { activities: ['Socratic: why can’t a 2-node cluster safely elect a leader after a partition?', 'Derive why quorums must overlap', 'Derive at-least-once + idempotency = effectively-once'] },
    5: { activities: ['Draw Raft leader election as a state diagram', 'Draw a saga with compensations for an order flow'] },
    6: { activities: ['DDIA chapters on replication, partitioning, transactions, consistency and consensus — closed-book summary per chapter', 'Raft paper §5 (the consensus algorithm)'] },
    7: { activities: ['Docker lab: 3-node etcd — predict election time, kill the leader, measure', 'Partition a node with `docker network disconnect`; predict which side accepts writes', 'Inject latency with `tc netem`; observe retry amplification'], lab: 'Docker Compose: 3× etcd, a load generator, toxiproxy or tc netem for faults.' },
    8: { activities: ['Build the idempotent consumer project without AI: producer → broker → consumer with a dedup table', 'Tests: duplicate delivery, crash before ack, poison message'] },
    9: { activities: ['Inject: kill the consumer between side effect and ack; diagnose duplicates in a time box', 'Measure throughput before and after batching acknowledgements'] },
    10: { activities: ['Without notes: explain CAP precisely, quorum intersection, and why exactly-once needs idempotency'] },
    11: { activities: ['Take the assessment after rating confidence; practical: add an outbox to your consumer project'] },
    12: { activities: ['Review cards; redraw the Raft state diagram from memory monthly'] },
    13: { activities: ['Write an ADR for a real system: consistency model and messaging guarantees, with ≥ 2 alternatives', 'Architecture review; cross-check contested claims (e.g. vendor guarantees) with a second model and the vendor docs'] },
  },
  cards: [
    { type: 'explain', front: 'Why does it matter that any two majorities of a cluster overlap?', back: 'A committed entry is stored on a majority; any future leader must win votes from a majority, which includes at least one node holding that entry. Raft’s election restriction then guarantees the new leader has every committed entry.', importance: 5 },
    { type: 'qa', front: 'State CAP precisely.', back: 'When a network partition occurs, a replicated system must choose between consistency (linearizability) and availability (every non-failed node answers). Without a partition, both are possible; PACELC adds that you then trade latency against consistency.', importance: 5 },
    { type: 'qa', front: 'At-least-once delivery + idempotent consumer = ?', back: 'Effectively-once processing: duplicates still arrive, but processing them again has no additional effect.', importance: 5 },
    { type: 'implement', front: 'Drill (15 min): sketch an idempotent consumer from memory.', back: 'In one DB transaction: INSERT message_id INTO processed (unique) → if conflict, skip; else apply the side effect; commit; then ack. Ack after commit, never before.', importance: 4 },
    { type: 'debug', front: 'After a broker failover, some orders are charged twice. Where do you look first?', back: 'Consumers that apply side effects before acknowledging: a crash or failover between charge and ack causes redelivery. Check for a missing idempotency key / dedup table and whether the payment call itself uses an idempotency key.', importance: 5 },
    { type: 'qa', front: 'Saga vs two-phase commit?', back: '2PC: a coordinator locks participants until all vote to commit — atomic but blocking and availability-hostile across services. Saga: a sequence of local transactions with compensating actions — available, but intermediate states are visible and compensations must be designed.', importance: 4 },
    { type: 'diagram', front: 'Reconstruct the Raft server state diagram (follower / candidate / leader).', back: RAFT, importance: 4 },
    { type: 'qa', front: 'Linearizability vs eventual consistency?', back: 'Linearizable: every operation appears to take effect atomically at one point between its start and end, consistent with real-time order. Eventual: replicas converge if writes stop; reads may be stale meanwhile.', importance: 4 },
    { type: 'predict', front: '3-node cluster with majority quorum; one node is partitioned away. Can the isolated node accept writes?', back: 'No. It cannot reach a majority (2 of 3), so it cannot commit; the 2-node side can elect or keep a leader and continue.', importance: 4 },
    { type: 'qa', front: 'Why should retries use exponential backoff with jitter?', back: 'Immediate or synchronised retries multiply load on a struggling dependency (retry storms). Backoff spreads them over time; jitter de-synchronises clients.', importance: 4 },
    { type: 'qa', front: 'Lamport clock rules?', back: 'Increment the counter before each local event or send; on receive, set it to max(local, received) + 1. The order is consistent with happened-before (causality), not real time.', importance: 3 },
    { type: 'qa', front: 'What is a fencing token?', back: 'A monotonically increasing number issued with a lock or lease; the storage rejects writes carrying an older token, so a paused former leader cannot corrupt data.', importance: 3 },
  ],
  exercises: [
    {
      rung: 2,
      title: 'Predict partition behaviour',
      prompt: 'A 3-node etcd cluster runs in Docker. You disconnect the current leader from the network. Predict: (1) can the old leader still commit writes? (2) what happens on the other two nodes and roughly when? Then run the lab and compare.',
      workedExample: 'Worked example (5-node cluster, 2 nodes isolated): the 3-node side still has a majority, so it elects a leader after an election timeout and keeps committing; the 2-node side cannot commit and rejects or stalls writes.',
      predictionPrompt: 'Your two predictions:',
      expectedOutput: '(1) No — the isolated leader cannot reach a majority, so its writes cannot commit (it steps down when it sees a higher term after healing). (2) The other two nodes miss heartbeats, one times out (typically within a second or two with default settings — verify your config), becomes candidate, wins 2/2 votes and serves writes.',
      hints: [
        'How many nodes must acknowledge a write before it commits?',
        'Quorum (majority) and leader election in Raft.',
        'The isolated node is 1 of 3 — never a majority. The other two together are a majority.',
        'old leader: append locally, cannot reach quorum → uncommitted; followers: election timeout → candidate → majority vote → new leader.',
        'Old leader cannot commit; the two connected nodes elect a new leader after an election timeout and continue serving writes.',
      ],
      timeBoxMin: 20,
    },
    {
      rung: 6,
      title: 'Kill the leader during writes (inject failures)',
      prompt: 'Run a steady write load against the 3-node cluster, then `docker kill` the leader. Before you do: predict the error rate and the length of the unavailability window. Measure both and explain any difference.',
      hints: [
        'What does a client see between the leader’s death and a new leader being elected?',
        'Election timeout and client retry behaviour.',
        'Writes fail or hang until a new leader is elected; clients that retry with backoff succeed afterwards.',
        'loop: write with timeout; record latency/error; kill leader at t=30s; plot errors over time.',
        'Expect a short window (election timeout + client retry) of failed/timeout writes, then recovery; non-idempotent writes retried during the window may duplicate.',
      ],
      timeBoxMin: 45,
    },
    {
      rung: 11,
      title: 'Idempotent consumer project (production-style, AI-free)',
      prompt: 'Build with Docker Compose: a producer, a broker (RabbitMQ or Redis Streams), and a consumer that charges a fake payment API. Guarantee effectively-once charging with a processed-messages table and an idempotency key. Tests: duplicate delivery, consumer crash between charge and ack, poison message → dead letter. Include structured logs and one metric.',
      hints: [
        'Where exactly can a crash cause the same message to be processed twice?',
        'Idempotency keys and the transactional outbox / inbox pattern.',
        'Record the message ID in the same transaction as the side effect; acknowledge only after commit.',
        'BEGIN; INSERT INTO inbox(message_id) …; IF duplicate → ROLLBACK, ack; ELSE charge(idempotencyKey = message_id); COMMIT; ack.',
        'Full reference design: inbox table with unique message_id, payment call with idempotency key = message_id, ack after commit, retry with backoff, dead-letter after N failures.',
      ],
      timeBoxMin: 240,
      aiFree: true,
    },
  ],
  assessment: {
    title: 'Distributed systems assessment',
    passMark: 0.8,
    practical: { title: 'Transactional outbox (AI-free)', prompt: 'Add a transactional outbox to your consumer project so that the "payment completed" event is published if and only if the charge is committed. Prove it with a crash test.', timeBoxMin: 120 },
    questions: [
      { prompt: 'During a partition, a CP system…', options: ['Refuses some requests to preserve consistency', 'Always answers every request', 'Abandons partition tolerance', 'Stops all nodes'], correctIndex: 0, errorType: 'conceptual', explanation: 'It sacrifices availability on the minority side.' },
      { prompt: 'Why can’t wall-clock timestamps order events across machines?', options: ['Clocks drift and skew, so later events can carry earlier timestamps', 'Timestamps are too large', 'NTP is disabled in containers', 'They can, with UTC'], correctIndex: 0, errorType: 'conceptual', explanation: 'Use logical clocks or a single sequencer.' },
      { prompt: 'Your consumer charges a card and then acks. It crashes between the two. With at-least-once delivery, what prevents a double charge?', options: ['An idempotency key / dedup record written with the side effect', 'Acking before charging', 'A longer visibility timeout', 'Exactly-once broker settings alone'], correctIndex: 0, errorType: 'implementation', explanation: 'Acking first risks losing the charge entirely.' },
      { prompt: 'A dependency is slow. Which retry policy avoids a retry storm?', options: ['Exponential backoff with jitter and a retry budget', 'Immediate retries', 'Fixed 100 ms retries forever', 'No timeout'], correctIndex: 0, errorType: 'implementation', explanation: 'Spread and cap retries.' },
      { prompt: 'In Raft, what triggers an election?', options: ['A follower’s election timeout elapses without hearing from a leader', 'Every write', 'A client request', 'A fixed schedule'], correctIndex: 0, errorType: 'retention', explanation: 'Randomised election timeouts.' },
      { prompt: 'A saga handles failure of a later step by…', options: ['Running compensating transactions for completed steps', 'Rolling back a global lock', 'Retrying forever', 'Ignoring it'], correctIndex: 0, errorType: 'retention', explanation: 'Compensations semantically undo prior steps.' },
    ],
  },
  progress: {
    stagesComplete: [0, 1, 2],
    stageInProgress: 3,
    diagnosticAnswers: [0, 1, 1, 0, 0, 1],
    timeInvested: 260,
    artifacts: [
      { stage: 1, kind: 'note', title: 'Discovery note', content: 'Distributed = independent failure + unreliable communication. Primary: DDIA. Consensus: Raft paper. Work decision: messaging guarantees for the order pipeline.' },
    ],
    evidence: [
      { type: 'quiz', daysAgo: 14, score: 0.8, passed: true, confidenceBefore: 5, source: 'assessment', notes: 'Recognition quiz: consistency models, CAP, delivery guarantees (8/10).' },
      { type: 'teachback', daysAgo: 3, score: 0.85, passed: false, notesUsed: true, rubric: { accuracy: 4, mechanism: 3, completeness: 3, clarity: 4, misconceptions: 3 }, source: 'teachback', notes: 'Teach-back on CAP and quorums — notes were open, so it cannot count toward Level 2.' },
    ],
    reviewedCards: 6,
    gaps: ['Weak prerequisite: Message queues'],
  },
};

/** Lightweight prerequisite concepts so the knowledge graph has structure. */
export const PREREQ_DEMOS = [
  {
    key: 'dns', name: 'DNS', domain: 'Networking', level: 2 as const, targetLevel: 2 as const, evidenceDaysAgo: 25, importance: 3,
    cards: [
      { front: 'What does a recursive resolver do?', back: 'Resolves a name on the client’s behalf by querying root, TLD and authoritative servers (with caching), returning the final answer.' },
      { front: 'What does a record’s TTL control?', back: 'How long resolvers may cache the answer before asking again.' },
    ],
  },
  {
    key: 'tcp', name: 'TCP', domain: 'Networking', level: 2 as const, targetLevel: 2 as const, evidenceDaysAgo: 35, importance: 4,
    cards: [
      { front: 'Why does TCP use a three-way handshake?', back: 'Both sides must agree on initial sequence numbers and confirm the other can send and receive before data flows.' },
      { front: 'Is TCP message-oriented or stream-oriented?', back: 'Stream-oriented: it delivers an ordered byte stream with no message boundaries.' },
    ],
  },
  {
    key: 'tls', name: 'TLS', domain: 'Security', level: 1 as const, targetLevel: 2 as const, evidenceDaysAgo: 40, importance: 4,
    cards: [
      { front: 'What three properties does TLS provide?', back: 'Confidentiality (encryption), integrity, and authentication of the server (optionally the client) via certificates.' },
      { front: 'What is SNI?', back: 'Server Name Indication: the host name sent in the ClientHello so the server can pick the right certificate — visible to observers unless ECH is used.' },
    ],
  },
  {
    key: 'threads', name: 'Threads & the thread pool', domain: '.NET', level: 2 as const, targetLevel: 2 as const, evidenceDaysAgo: 50, importance: 3,
    cards: [
      { front: 'Why use a thread pool instead of creating threads?', back: 'Thread creation is expensive; a pool reuses threads for short work items and controls concurrency.' },
      { front: 'What does the .NET thread pool do when work queues up and threads are blocked?', back: 'It injects additional threads gradually (hill-climbing), which is why blocking causes slow recovery (starvation).' },
    ],
  },
  {
    key: 'queues', name: 'Message queues', domain: 'Distributed systems', level: 1 as const, targetLevel: 2 as const, evidenceDaysAgo: 16, importance: 4,
    cards: [
      { front: 'Queue vs pub/sub topic?', back: 'A queue delivers each message to one consumer in a group (work distribution); a topic delivers each message to every subscriber.' },
      { front: 'What is a dead-letter queue?', back: 'Where messages go after repeated processing failures, so poison messages do not block the queue.' },
    ],
  },
];
