import type { DemoSpec } from './types';

const SEQ = `sequenceDiagram
  participant B as Browser
  participant D as DNS resolver
  participant S as Server
  B->>D: A/AAAA query for example.com
  D-->>B: IP address
  B->>S: TCP SYN
  S-->>B: SYN-ACK
  B->>S: ACK
  B->>S: TLS ClientHello (SNI: example.com)
  S-->>B: ServerHello, certificate, Finished
  B->>S: Finished + GET / HTTP/1.1 (Host: example.com)
  S-->>B: HTTP/1.1 200 OK (Content-Length / chunked body)`;

export const HTTP_DEMO: DemoSpec = {
  key: 'http',
  name: 'HTTP',
  domain: 'Networking',
  conceptType: 'protocol',
  intendedUse: 'production',
  familiarity: 1,
  targetLevel: 4,
  importance: 5,
  objective: 'Reason precisely about HTTP request/response semantics, caching, connection management and security, and build a minimal HTTP/1.1 server from raw sockets.',
  levelBand: 'Beginner → intermediate',
  effort: { hours: 25, note: '≈ 3–4 weeks at 60 min/day: 8 h study, 10 h labs and implementation, 4 h debugging, 3 h review.' },
  createdDaysAgo: 28,
  prereqKeys: ['dns', 'tcp', 'tls'],
  relatedKeys: ['async-dotnet'],
  map: {
    concept: 'HTTP',
    summary: 'HTTP is a stateless, application-level request/response protocol. Its semantics (methods, status codes, headers, caching) are shared by HTTP/1.1, HTTP/2 and HTTP/3, which differ in how messages are framed and transported.',
    prerequisites: [
      { name: 'DNS', essential: true, why: 'Clients resolve the host name before any connection is made.' },
      { name: 'TCP', essential: true, why: 'HTTP/1.1 and HTTP/2 run over TCP; framing and connection reuse depend on it.' },
      { name: 'TLS', essential: true, why: 'HTTPS is HTTP over TLS; most production traffic is encrypted.' },
      { name: 'Client-server model', essential: true, why: 'HTTP is defined in terms of clients, servers and intermediaries.' },
      { name: 'URLs & URIs', essential: true, why: 'Requests target resources identified by URIs.' },
      { name: 'Sockets', essential: false, why: 'Needed for the raw-socket server lab.' },
    ],
    nodes: [
      { name: 'Request/response structure', dimension: 'components', essential: true, objectives: ['Identify the request line, header fields and body of a raw message', 'Explain why HTTP/1.1 requires the Host header'] },
      { name: 'Methods & semantics', dimension: 'definition', essential: true, objectives: ['Classify methods as safe and/or idempotent', 'Explain why idempotency makes retries safe'] },
      { name: 'Status codes', dimension: 'protocols & standards', essential: true, objectives: ['Distinguish 401 vs 403 and 301/302/307/308', 'Predict the status code for a conditional request'] },
      { name: 'Headers', dimension: 'components', essential: true, objectives: ['Explain content negotiation and Content-Type', 'Use Vary correctly'] },
      { name: 'Message framing', dimension: 'internal mechanism', essential: true, objectives: ['Explain Content-Length vs chunked transfer coding', 'Predict client behaviour when framing is wrong'] },
      { name: 'Cookies & state', dimension: 'state transitions', essential: true, objectives: ['Explain Secure, HttpOnly and SameSite', 'Trace a session cookie across requests'] },
      { name: 'Caching', dimension: 'performance', essential: true, objectives: ['Explain freshness vs validation', 'Predict 200 vs 304 for conditional requests'] },
      { name: 'Connection management', dimension: 'lifecycle', essential: true, objectives: ['Explain persistent connections and head-of-line blocking'] },
      { name: 'Security (HTTPS, CORS, HSTS)', dimension: 'security', essential: true, objectives: ['State what HTTPS does and does not hide', 'Explain a CORS preflight'] },
      { name: 'Troubleshooting', dimension: 'debugging', essential: true, objectives: ['Diagnose a failing request with curl -v, DevTools and Wireshark'] },
      { name: 'HTTP/2', dimension: 'advanced extensions', essential: false, objectives: ['Explain streams, multiplexing and HPACK'] },
      { name: 'HTTP/3 & QUIC', dimension: 'advanced extensions', essential: false, objectives: ['Explain why HTTP/3 runs over QUIC'] },
    ],
    edges: [
      { from: 'Client-server model', to: 'Request/response structure', type: 'prereq' },
      { from: 'URLs & URIs', to: 'Request/response structure', type: 'prereq' },
      { from: 'Request/response structure', to: 'Methods & semantics', type: 'prereq' },
      { from: 'Request/response structure', to: 'Status codes', type: 'prereq' },
      { from: 'Request/response structure', to: 'Headers', type: 'prereq' },
      { from: 'TCP', to: 'Message framing', type: 'prereq' },
      { from: 'Headers', to: 'Message framing', type: 'prereq' },
      { from: 'Headers', to: 'Cookies & state', type: 'prereq' },
      { from: 'Headers', to: 'Caching', type: 'prereq' },
      { from: 'TCP', to: 'Connection management', type: 'prereq' },
      { from: 'Connection management', to: 'HTTP/2', type: 'prereq' },
      { from: 'HTTP/2', to: 'HTTP/3 & QUIC', type: 'prereq' },
      { from: 'TLS', to: 'Security (HTTPS, CORS, HSTS)', type: 'prereq' },
      { from: 'Status codes', to: 'Troubleshooting', type: 'related' },
      { from: 'DNS', to: 'Troubleshooting', type: 'related' },
      { from: 'Sockets', to: 'Message framing', type: 'related' },
    ],
    misconceptions: [
      'HTTPS hides the domain name you are visiting from the network.',
      'PUT and POST are interchangeable.',
      'A 304 response means the server sent the resource again.',
      '`Cache-Control: no-cache` means the response is never cached.',
      'HttpOnly cookies are encrypted.',
      '401 and 403 mean the same thing.',
    ],
    experiments: [
      'Run `curl -v https://example.com` and predict how many round trips happen before the first response byte.',
      'Send a conditional GET with If-None-Match and predict 200 vs 304.',
      'Serve a response without Content-Length from your raw-socket server on a keep-alive connection and predict what curl does.',
      'Capture an HTTPS page load in Wireshark and list what is visible in plaintext (DNS query, SNI).',
    ],
    sources: [
      { title: 'RFC 9110 — HTTP Semantics', url: 'https://www.rfc-editor.org/rfc/rfc9110', type: 'specification', authority: 'spec' },
      { title: 'RFC 9112 — HTTP/1.1', url: 'https://www.rfc-editor.org/rfc/rfc9112', type: 'specification', authority: 'spec' },
      { title: 'RFC 9111 — HTTP Caching', url: 'https://www.rfc-editor.org/rfc/rfc9111', type: 'specification', authority: 'spec' },
      { title: 'RFC 9113 — HTTP/2', url: 'https://www.rfc-editor.org/rfc/rfc9113', type: 'specification', authority: 'spec' },
      { title: 'RFC 9114 — HTTP/3', url: 'https://www.rfc-editor.org/rfc/rfc9114', type: 'specification', authority: 'spec' },
      { title: 'RFC 6265 — HTTP State Management Mechanism (cookies)', url: 'https://www.rfc-editor.org/rfc/rfc6265', type: 'specification', authority: 'spec' },
      { title: 'MDN Web Docs — HTTP', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP', type: 'reference', authority: 'official' },
    ],
  },
  diagnostic: [
    { prompt: 'Before a browser can open a TCP connection to api.example.com, what must happen first?', options: ['Resolve the name to an IP address (DNS)', 'Complete a TLS handshake', 'Send an OPTIONS request', 'Receive a cookie'], correctIndex: 0, probes: 'prerequisite', prereq: 'DNS', explanation: 'A connection needs an IP address; TLS happens after TCP connects.' },
    { prompt: 'Which transport does HTTP/1.1 normally run over?', options: ['UDP', 'TCP', 'QUIC', 'ICMP'], correctIndex: 1, probes: 'prerequisite', prereq: 'TCP', explanation: 'HTTP/1.1 and HTTP/2 use TCP; HTTP/3 uses QUIC over UDP.' },
    { prompt: 'What does TLS add to HTTP in HTTPS?', options: ['Encryption, integrity and server authentication', 'Header compression', 'Caching', 'Routing'], correctIndex: 0, probes: 'prerequisite', prereq: 'TLS', explanation: 'TLS secures the channel; it does not change HTTP semantics.' },
    { prompt: 'With HTTPS, what can a network observer typically still see?', options: ['The full URL path', 'The request body', 'The server host name (DNS query / SNI)', 'The cookies'], correctIndex: 2, probes: 'misconception', explanation: 'Unless encrypted DNS and ECH are used, the host name is visible.' },
    { prompt: 'Which method is defined as idempotent?', options: ['POST', 'PATCH', 'PUT', 'CONNECT'], correctIndex: 2, probes: 'core', explanation: 'PUT, DELETE and safe methods are idempotent; POST and PATCH are not.' },
    { prompt: 'A client receives 304 Not Modified. What happened?', options: ['The server resent the resource', 'The cached copy is still valid and no body was sent', 'The resource was deleted', 'A redirect occurred'], correctIndex: 1, probes: 'misconception', explanation: '304 confirms the cached representation can be reused.' },
    { prompt: 'Which pairing is correct?', options: ['401: not authenticated · 403: authenticated but not permitted', '401: not permitted · 403: not authenticated', 'Both mean the same', '401 is a client timeout'], correctIndex: 0, probes: 'core', explanation: '401 asks for credentials; 403 refuses regardless.' },
  ],
  stagePlans: {
    1: { activities: ['Write in 3 sentences what problem HTTP solves (stateless request/response over a reliable transport)', 'Choose RFC 9110 (semantics) as the primary source; MDN as the secondary reference', 'Note the RFC numbers and publication year of the HTTP/1.1, /2 and /3 specifications'] },
    2: { activities: ['Review the HTTP map; mark DNS and TCP known if you hold them at Level 2', 'Keep HTTP/2 and HTTP/3 collapsed until HTTP/1.1 framing is solid', 'Expand TLS into its own concept if it is below Level 2'] },
    3: { activities: ['Analogy: HTTP as letters carried by a courier (TCP); write where it breaks (streaming bodies, multiplexing)', 'Explain a page load to a junior in 5 sentences', 'Predict how many TCP connections a page with 20 assets opens over HTTP/1.1 vs HTTP/2'] },
    4: { activities: ['Socratic: why must an HTTP/1.1 message declare its length or use chunked encoding?', 'Derive why GET must be safe and PUT idempotent (retries over unreliable networks)', 'Write the causal chain from typing a URL to the first byte rendered'] },
    5: { activities: ['Draw the sequence: DNS → TCP handshake → TLS handshake → request → response', 'Draw the cache decision flow for a request with Cache-Control and ETag', 'Add the sequence diagram as a reconstruction card'] },
    6: { activities: ['RFC 9110 §9 (methods) and §15 (status codes): closed-book summary after each', 'RFC 9111 caching: freshness, validation, Cache-Control directives', 'MDN cookies guide, then RFC 6265 attributes'] },
    7: { activities: ['Use curl -v and DevTools on a real site; predict headers before looking', 'Send conditional requests (If-None-Match) and predict 200 vs 304', 'Capture an HTTPS load in Wireshark: list what is visible in plaintext'], lab: 'Tools: browser DevTools, curl, Bruno or Postman, Wireshark.' },
    8: { activities: ['Build a minimal HTTP/1.1 server from raw sockets — no HTTP library, AI completions off', 'Parse the request line and headers; respond with correct Content-Length', 'Write your own tests with curl: GET, HEAD, 404, two requests on one keep-alive connection'], lab: 'Any language with a socket API. Keep it under 200 lines.' },
    9: { activities: ['Inject faults: wrong Content-Length, missing CRLF, slow client; diagnose with curl -v and Wireshark', 'Debug a stale-asset bug after a deploy (Cache-Control vs ETag)', 'Measure requests/second before and after enabling keep-alive'] },
    10: { activities: ['Without notes: explain what happens from typing a URL to rendering the first byte, including caching and connection reuse'] },
    11: { activities: ['Take the HTTP assessment after rating your confidence', 'Practical (AI-free): add ETag + If-None-Match support to your raw-socket server'] },
    12: { activities: ['Review HTTP cards daily; reconstruct the request sequence diagram weekly', 'Re-implement the request parser from memory every few weeks'] },
    13: { activities: ['Design the caching strategy for a public API that also serves per-user data; write an ADR with ≥ 2 alternatives', 'Get an architecture review; cross-check any contested claim with a second model'] },
  },
  cards: [
    { type: 'qa', front: 'What makes an HTTP method idempotent? Which of GET, POST, PUT, DELETE are idempotent?', back: 'Repeating the request has the same intended effect on the server as sending it once. GET, PUT and DELETE are idempotent; POST is not (RFC 9110 §9.2.2).', importance: 5 },
    { type: 'explain', front: 'Why must an HTTP/1.1 message declare Content-Length or use chunked transfer coding?', back: 'TCP is a byte stream with no message boundaries. On a persistent connection the receiver must know where the body ends to find the start of the next message; otherwise it can only read until the connection closes.', importance: 5 },
    { type: 'qa', front: '401 vs 403?', back: '401 Unauthorized: no valid credentials — the server sends WWW-Authenticate. 403 Forbidden: the server understood the request but refuses it; re-authenticating will not help.', importance: 4 },
    { type: 'predict', front: 'A cached response has ETag "v7". The client sends `GET /a` with `If-None-Match: "v7"` and the resource has not changed. What does the server return?', back: '304 Not Modified with no body. The client reuses its cached copy (and updates stored metadata from the 304 headers).', importance: 4 },
    { type: 'qa', front: 'Cookie attributes Secure, HttpOnly, SameSite — what does each do?', back: 'Secure: only sent over HTTPS. HttpOnly: not readable from JavaScript (document.cookie) — not encrypted. SameSite (Strict/Lax/None): limits sending on cross-site requests, mitigating CSRF.', importance: 4 },
    { type: 'diagram', front: 'Reconstruct the HTTPS page-load sequence diagram (DNS → TCP → TLS → HTTP).', back: SEQ, importance: 5 },
    { type: 'explain', front: 'What problem does HTTP/2 multiplexing solve, and what problem remains?', back: 'It removes HTTP-level head-of-line blocking by interleaving many streams on one connection. TCP-level head-of-line blocking remains — one lost packet stalls every stream — which HTTP/3 addresses by running over QUIC.', importance: 3 },
    { type: 'qa', front: '301 vs 302 vs 307 vs 308?', back: '301 and 308 are permanent; 302 and 307 temporary. 307 and 308 forbid changing the method (POST stays POST); clients historically turned 301/302 POSTs into GETs.', importance: 3 },
    { type: 'qa', front: 'With HTTPS, what can a network observer still see?', back: 'Destination IP, usually the host name (plain DNS queries; SNI in the TLS ClientHello unless ECH is used), plus timing and message sizes. Not the path, headers or body.', importance: 4 },
    { type: 'implement', front: 'Drill (10 min): from memory, write a function that parses an HTTP/1.1 request line and header fields from a raw string.', back: 'Split on CRLF. Line 1 = METHOD SP request-target SP HTTP-version. Header lines until the empty line; names are case-insensitive; trim optional whitespace around values; reject obs-fold. Body length from Content-Length or chunked.', importance: 4 },
    { type: 'debug', front: 'After a deploy, some users run the old JS bundle for a day. Headers: `Cache-Control: max-age=86400`, no ETag, same URL. Root cause and fix?', back: 'The cached copy stays fresh for 24 h at an unchanged URL, so browsers never revalidate. Fix: content-hashed file names with long max-age (+ immutable), and HTML served with no-cache/short max-age so it revalidates and points to the new bundle.', importance: 4 },
    { type: 'qa', front: 'What does `Cache-Control: no-cache` mean?', back: 'The response may be stored, but must be revalidated with the origin before each reuse. "Do not store at all" is no-store.', importance: 4 },
    { type: 'predict', front: 'Two requests share one HTTP/1.1 keep-alive connection, without pipelining. When can the client send the second request?', back: 'After the first response is completely received — its end determined by Content-Length or the final zero-length chunk.', importance: 3 },
  ],
  exercises: [
    {
      rung: 2,
      title: 'Predict a conditional request',
      prompt: 'You fetched https://example.com/ and saved its ETag. Now you send the same request with `If-None-Match: <that ETag>`. Predict the status code and whether a body is returned, then run it with curl.',
      workedExample: 'Worked example (Last-Modified validation):\n1. First GET → 200, `Last-Modified: Tue, 01 Jul 2025 10:00:00 GMT`.\n2. Second GET with `If-Modified-Since: Tue, 01 Jul 2025 10:00:00 GMT`.\n3. Unchanged resource → 304, no body; the client reuses its cache.\nEach step: the validator proves the cached copy is current without transferring it again.',
      predictionPrompt: 'Status code and body?',
      expectedOutput: '304 Not Modified with no body — if the server issues ETags and the resource is unchanged. If the server sends no ETag, you will get 200.',
      hints: [
        'What question is If-None-Match asking the server?',
        'Conditional requests / validation (RFC 9110 §13).',
        'The server compares your ETag with the current representation’s ETag; a match means your copy is still valid.',
        'if (requestEtag == currentEtag) → 304, no body; else → 200 + body + ETag header.',
        'Run: `curl -sI https://example.com/ -H "If-None-Match: \\"<etag>\\""` → `HTTP/2 304` with no body when unchanged.',
      ],
      timeBoxMin: 10,
    },
    {
      rung: 4,
      title: 'Complete the raw-socket server',
      prompt: 'Complete the TODOs so the server parses headers and returns a correct Content-Length. Test it with `curl -v http://localhost:8080/`.',
      starter: `import socket

def handle(conn):
    data = b""
    while b"\\r\\n\\r\\n" not in data:
        chunk = conn.recv(1024)
        if not chunk:
            return
        data += chunk
    head = data.split(b"\\r\\n\\r\\n", 1)[0].decode("latin-1")
    request_line, *header_lines = head.split("\\r\\n")
    method, target, version = request_line.split(" ")
    headers = {}
    # TODO 1: fill headers (case-insensitive names, trimmed values)
    body = f"You asked for {target}\\n".encode()
    # TODO 2: build a response with status line, Content-Type and Content-Length
    response = b""
    conn.sendall(response)

with socket.create_server(("127.0.0.1", 8080)) as srv:
    while True:
        conn, _ = srv.accept()
        with conn:
            handle(conn)`,
      hints: [
        'How will the client know where your response body ends?',
        'Message framing: Content-Length (RFC 9112 §6).',
        'Header names are case-insensitive; Content-Length is the byte length of the encoded body, not the string length.',
        'for line in header_lines: name, _, value = line.partition(":"); headers[name.strip().lower()] = value.strip()\nresponse = status_line + headers + CRLF + body',
        'response = (f"HTTP/1.1 200 OK\\r\\nContent-Type: text/plain\\r\\nContent-Length: {len(body)}\\r\\n\\r\\n").encode() + body',
      ],
      timeBoxMin: 45,
    },
    {
      rung: 5,
      title: 'Minimal HTTP/1.1 server from raw sockets (AI-free)',
      prompt: 'From a blank file, with AI completions off: implement an HTTP/1.1 server on raw sockets that (1) serves GET and HEAD for two paths, (2) returns 404 otherwise, (3) sets Content-Length, (4) keeps the connection open for a second request. Write your own tests (curl scripts or a test file) that prove all four.',
      hints: [
        'Which parts of the request do you need to read before you can respond?',
        'Request line, header section, and message framing for persistent connections.',
        'Loop on the same socket: after sending a complete response, read the next request; close on `Connection: close` or EOF.',
        'loop { read until CRLFCRLF; parse; route; write status line + headers (Content-Length) + CRLF + body (omit body for HEAD) }',
        'See the completed starter from rung 4, extended with a routing table, HEAD handling and a keep-alive read loop.',
      ],
      timeBoxMin: 120,
      aiFree: true,
    },
  ],
  assessment: {
    title: 'HTTP assessment',
    passMark: 0.8,
    practical: { title: 'Conditional GET (AI-free)', prompt: 'Add ETag generation and If-None-Match handling to your raw-socket server. Your tests must show 200 + ETag on the first request and 304 with no body on the second.', timeBoxMin: 60 },
    questions: [
      { prompt: 'Why can a client safely retry a timed-out PUT but not necessarily a POST?', options: ['PUT is idempotent: repeating it has the same intended effect', 'PUT responses are always cached', 'POST bodies are larger', 'Servers ignore duplicate POSTs'], correctIndex: 0, errorType: 'conceptual', explanation: 'Idempotency (RFC 9110 §9.2.2) makes automatic retries safe.' },
      { prompt: 'What does `Cache-Control: no-cache` mean?', options: ['Never store the response', 'Store it, but revalidate before every reuse', 'Cache only in the browser', 'Cache for 0 seconds then delete'], correctIndex: 1, errorType: 'conceptual', explanation: 'no-store forbids storage; no-cache requires validation.' },
      { prompt: 'Your server sends a response with neither Content-Length nor chunked coding on a keep-alive connection. What does the client do?', options: ['Reads the body until the connection closes, so the connection cannot be reused', 'Assumes an empty body', 'Returns 411 Length Required', 'Switches to HTTP/2'], correctIndex: 0, errorType: 'implementation', explanation: 'Without framing, the end of the body is signalled only by connection close.' },
      { prompt: 'Which header field must every HTTP/1.1 request include?', options: ['Host', 'Accept', 'User-Agent', 'Connection'], correctIndex: 0, errorType: 'implementation', explanation: 'RFC 9112 requires Host on every HTTP/1.1 request.' },
      { prompt: 'Which status code means "moved permanently; do not change the method"?', options: ['301', '302', '307', '308'], correctIndex: 3, errorType: 'retention', explanation: '308 Permanent Redirect preserves the method.' },
      { prompt: 'Which RFC (2022) defines HTTP semantics shared by all HTTP versions?', options: ['RFC 2616', 'RFC 9110', 'RFC 7231', 'RFC 6265'], correctIndex: 1, errorType: 'retention', explanation: 'RFC 9110 obsoletes RFC 7231 (which replaced RFC 2616).' },
      { prompt: 'Why does HTTP/3 run over QUIC instead of TCP?', options: ['To avoid TCP head-of-line blocking across multiplexed streams', 'Because TCP cannot carry TLS', 'To remove the need for DNS', 'To make requests stateless'], correctIndex: 0, errorType: 'conceptual', explanation: 'QUIC delivers streams independently, so one lost packet stalls only its stream.' },
    ],
  },
  progress: {
    stagesComplete: [0, 1, 2, 3, 4, 5],
    stageInProgress: 6,
    diagnosticAnswers: [0, 1, 0, 0, 2, 0, 0],
    checklist: { 6: [0] },
    timeInvested: 410,
    artifacts: [
      { stage: 1, kind: 'note', title: 'Discovery note', content: 'HTTP lets clients ask servers for representations of resources with a stateless request/response exchange over a reliable transport. Primary source: RFC 9110 (2022). Secondary: MDN HTTP docs. Versions: HTTP/1.1 = RFC 9112, HTTP/2 = RFC 9113, HTTP/3 = RFC 9114 (all 2022).' },
      { stage: 1, kind: 'link', title: 'RFC 9110 — HTTP Semantics', url: 'https://www.rfc-editor.org/rfc/rfc9110' },
      { stage: 3, kind: 'note', title: 'Intuition: letters via courier', content: 'Requests are letters, TCP is the courier. Breaks down for: streamed bodies (no "whole letter"), HTTP/2 multiplexing (many letters interleaved in one envelope), and server push.' },
      { stage: 4, kind: 'note', title: 'First principles: why framing exists', content: '1. TCP delivers a byte stream without boundaries. 2. Persistent connections carry many messages. 3. So each message must carry its own length (Content-Length) or a self-delimiting encoding (chunked). 4. Without either, only connection close marks the end → no reuse.' },
      { stage: 5, kind: 'diagram', title: 'HTTPS page-load sequence', content: SEQ },
    ],
    evidence: [
      { type: 'quiz', daysAgo: 20, score: 0.9, passed: true, confidenceBefore: 4, source: 'assessment', notes: 'Recognition quiz: methods, status codes, headers (9/10).' },
      { type: 'teachback', daysAgo: 10, score: 0.8, passed: true, notesUsed: false, rubric: { accuracy: 3, mechanism: 3, completeness: 3, clarity: 4, misconceptions: 3 }, source: 'teachback', notes: 'No-notes teach-back: URL → first byte, including caching. Weakest: HTTP/2 multiplexing.' },
      { type: 'implementation', daysAgo: 4, score: 1, passed: true, hintMax: 4, passesOwnTests: true, source: 'exercise', exerciseIndex: 2, notes: 'Raw-socket server — finished after opening hint H4 (pseudo-code). Recorded as AI-assisted: excluded from Level 4.' },
    ],
    reviewedCards: 9,
    journal: [
      {
        template: 'experiment-log',
        daysAgo: 6,
        fields: {
          hypothesis: 'Conditional requests avoid re-downloading unchanged resources.',
          prediction: 'Second request with If-None-Match returns 304 with no body.',
          setup: 'curl -sI https://example.com/ ; then curl -sI -H \'If-None-Match: "<etag>"\' https://example.com/',
          result: '304 Not Modified, no body, same ETag.',
          explanation: 'Prediction correct. Surprise: the 304 still carried Cache-Control, which refreshes stored metadata.',
        },
      },
    ],
    misconceptions: ['`Cache-Control: no-cache` means the response is never cached.'],
  },
};
