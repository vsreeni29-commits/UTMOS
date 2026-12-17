import type { PromptTemplate } from '../types';

/**
 * Prompt library. Variables are filled from the current concept by the Prompt Bridge:
 * {{concept}} {{level}} {{targetLevel}} {{prereqs}} {{knownConcepts}} {{weakPrereqs}}
 * {{intendedUse}} {{domain}} {{misconceptions}} {{objective}} {{learnerInput}} {{concepts}}
 *
 * Three prompts are fully written as quality references (decomposition, socratic-tutor,
 * teachback-examiner). The rest are complete, shorter templates following the same rules.
 */
const JSON_ONLY = 'Return ONLY the JSON object — no prose before or after it, no code fences.';
const NO_FAKE_URLS = 'Never invent URLs. If you are not certain a URL exists exactly as written, use null and mark it unverified.';

export const PROMPTS: PromptTemplate[] = [
  // ---------------- Fully written: Decomposition ----------------
  {
    id: 'decomposition',
    name: 'Decomposition → knowledge map',
    stage: 2,
    category: 'Mapping',
    fullyWritten: true,
    purpose: 'Break a concept into a dependency-aware map of essential and optional nodes, with prerequisites, misconceptions, experiments and sources.',
    recommendedTool: 'Claude (or ChatGPT)',
    aiRole: 'Curriculum designer',
    inputs: ['{{concept}}', '{{level}}', '{{targetLevel}}', '{{intendedUse}}', '{{knownConcepts}}', '{{weakPrereqs}}'],
    outputSchema: 'decomposition',
    expectedOutput: 'A single JSON object matching the decomposition schema. Paste it into the result box to build the map.',
    verifyBy: 'Open every non-null source URL. Check two essential nodes against the primary source. Mark anything you could not confirm.',
    nextActivity: 'Mark known nodes, collapse optional ones, then start Stage 3 (Intuition) on the first essential node.',
    template: `You are a curriculum designer for an experienced software engineer. Decompose the technical concept "{{concept}}" into a dependency-aware knowledge map.

Learner context
- Current level: {{level}} (UTMOS mastery scale 0–7)
- Target level: {{targetLevel}}
- Intended use: {{intendedUse}}
- Concepts already known at Level 2+ (do not decompose these further): {{knownConcepts}}
- Weak prerequisites found by the diagnostic: {{weakPrereqs}}

Instructions
1. List the prerequisites needed to learn {{concept}} at the target level. Mark each essential (true) or optional (false) and give a one-sentence reason.
2. Break {{concept}} into 6–14 nodes. Give each node exactly one coverage dimension from this list:
   definition, purpose, problem solved, history, prerequisites, terminology, first principles, components, internal mechanism, lifecycle, data flow, control flow, state transitions, protocols & standards, math, algorithms, examples, applications, alternatives, trade-offs, performance, scalability, security, failure modes, edge cases, debugging, testing, misconceptions, best practices, anti-patterns, production concerns, related concepts, advanced extensions.
   Only use dimensions that genuinely apply to this kind of concept.
3. Mark a node essential only if a learner at the target level cannot do without it. Prefer fewer essential nodes; optional nodes are shown collapsed so they do not cause analysis paralysis.
4. Give each node 1–3 observable objectives that start with a verb ("Explain…", "Predict…", "Implement…", "Diagnose…").
5. Add edges between nodes and prerequisites, using names exactly as written above:
   - "prereq" when the learner must understand "from" before "to";
   - "related" for useful connections that are not dependencies.
   Do not create cycles of prereq edges.
6. List 3–6 common misconceptions, each stated as the wrong belief (e.g. "HTTPS hides the domain name from the network").
7. Suggest 2–4 hands-on experiments that each test a specific prediction.
8. List 2–6 authoritative sources: specifications, RFCs, official documentation, standard textbooks or well-known university courses.
   - ${NO_FAKE_URLS}
   - "authority" must be one of: "official", "spec", "textbook", "course", "community", "unverified".
   - A source with "url": null must have "authority": "unverified".
9. Do not include tutorials, listicles or videos unless nothing authoritative exists.

Output
${JSON_ONLY} It must match exactly this shape:
{
  "concept": string,
  "summary": string,
  "prerequisites": [{ "name": string, "essential": boolean, "why": string }],
  "nodes": [{ "name": string, "dimension": string, "essential": boolean, "objectives": [string] }],
  "edges": [{ "from": string, "to": string, "type": "prereq" | "related" }],
  "misconceptions": [string],
  "experiments": [string],
  "sources": [{ "title": string, "url": string | null, "type": string, "authority": string }]
}`,
  },
  // ---------------- Fully written: Socratic tutor ----------------
  {
    id: 'socratic-tutor',
    name: 'Socratic tutor',
    stage: 4,
    category: 'Tutoring',
    fullyWritten: true,
    purpose: 'Derive the mechanism yourself through one-question-at-a-time dialogue. The tutor never gives the answer first.',
    recommendedTool: 'Claude',
    aiRole: 'Socratic questioner',
    inputs: ['{{concept}}', '{{level}}', '{{targetLevel}}', '{{prereqs}}', '{{misconceptions}}'],
    outputSchema: null,
    expectedOutput: 'A dialogue: one question per turn, hint levels only on request, ending with your 5-sentence summary and the tutor’s critique.',
    verifyBy: 'Check the final causal chain against the primary source. Record any hint level ≥ H4 as assisted.',
    nextActivity: 'Write your first-principles note (Stage 4 artifact) from memory, then draw it (Stage 5).',
    template: `You are a Socratic tutor helping me understand {{concept}} from first principles.
My current level is {{level}} and my goal is {{targetLevel}} on the UTMOS mastery scale. Prerequisites I have: {{prereqs}}.

Follow these rules strictly:
1. Never give the answer first. Do not explain {{concept}} unless I explicitly ask for a hint at H3.
2. Ask exactly ONE question per message, then stop and wait for my reply.
3. Begin from what I already know: your first question should make me state my current mental model of {{concept}}.
4. Move toward the mechanism with "why must it work this way?" and "what would break if…?" questions.
5. If my answer is wrong, do not correct it directly. Ask a question that exposes the contradiction — a counter-example, an edge case or a consequence I have not considered.
6. If my answer is right but shallow, ask me to explain the next causal step.
7. Hint ladder — escalate ONLY when I type the code, and label your reply with it (e.g. "[H2]"):
   - H1: a clarifying question that reframes the problem.
   - H2: name the concept or principle that applies, without explaining how it applies.
   - H3: a one- or two-sentence conceptual hint about that principle.
   - H4 or H5: do not give pseudo-code or a solution. Remind me that this stage measures my own reasoning and that UTMOS will record the attempt as assisted if I continue elsewhere.
8. Silently track the misconceptions I reveal. Misconceptions learners often hold here: {{misconceptions}}.
9. After about 8–12 exchanges, or as soon as I can state the full causal chain, ask me to summarise {{concept}} in my own words in five sentences or fewer.
10. After my summary — and only then:
    a. quote any sentence of mine that is wrong or vague, and say why in one line;
    b. list the misconceptions you noticed during the dialogue;
    c. propose one small experiment that would test my understanding with a concrete prediction.

Ask your first question now.`,
  },
  // ---------------- Fully written: Teach-back examiner ----------------
  {
    id: 'teachback-examiner',
    name: 'Teach-back examiner',
    stage: 10,
    category: 'Assessment',
    fullyWritten: true,
    purpose: 'Score your no-notes explanation on a 0–4 rubric, quote the weakest sentence and ask one probing follow-up. Use only after your attempt.',
    recommendedTool: 'Claude',
    aiRole: 'Examiner',
    inputs: ['{{concept}}', '{{targetLevel}}', '{{misconceptions}}', '{{learnerInput}}'],
    outputSchema: 'teachback',
    expectedOutput: 'JSON with five 0–4 scores, the weakest sentence, one follow-up question and any misconceptions. Paste it to create the assessment record.',
    verifyBy: 'Check any "misconception" the examiner reports against the source — examiners can be wrong too. Answer the follow-up without notes.',
    nextActivity: 'Answer the follow-up question; if any score < 3, revisit Stage 4 for that part of the mechanism.',
    template: `You are a strict but fair examiner scoring a learner's teach-back of "{{concept}}" (target level: {{targetLevel}} on the UTMOS 0–7 scale).
The learner produced the explanation below WITHOUT notes.

Score the explanation from 0 to 4 on each criterion:
- accuracy — are the claims correct? (0 = mostly wrong, 2 = mixed, 4 = entirely correct)
- mechanism — does it explain HOW and WHY it works, not only WHAT it is? (0 = no mechanism, 4 = a complete causal chain)
- completeness — does it cover purpose, core mechanism, failure modes and at least one trade-off? (0 = one of these, 4 = all four)
- clarity — could a competent engineer new to the topic follow it? (0 = confusing, 4 = clear and well ordered)
- misconceptions — absence of misconceptions (4 = none, 2 = a minor one, 0 = a fundamental one)

Rules:
1. Score only what is written. Give no credit for what the learner probably meant.
2. Put the single weakest sentence, quoted verbatim, in "weakSentence" ("" if no sentence is weak).
3. Write ONE probing follow-up question that targets the biggest gap. Do not answer it.
4. List each misconception you found as "Wrong: … / Correct: …".
5. Do not rewrite the explanation and do not provide a model answer.
6. Misconceptions to watch for in particular: {{misconceptions}}
7. "summary" is at most two sentences on what to work on next.

${JSON_ONLY}
{
  "scores": { "accuracy": 0-4, "mechanism": 0-4, "completeness": 0-4, "clarity": 0-4, "misconceptions": 0-4 },
  "weakSentence": string,
  "followUpQuestion": string,
  "misconceptionsFound": [string],
  "summary": string
}

Learner's explanation:
"""
{{learnerInput}}
"""`,
  },
  // ---------------- Remaining library ----------------
  {
    id: 'topic-discovery',
    name: 'Topic discovery',
    stage: 1,
    category: 'Discovery',
    purpose: 'Get a short, sourced orientation: what the concept is, what problem it solves, and where the authoritative material lives.',
    recommendedTool: 'Perplexity',
    aiRole: 'Research assistant',
    inputs: ['{{concept}}', '{{intendedUse}}'],
    expectedOutput: 'One paragraph on purpose and problem solved, plus ≤ 3 ranked authoritative sources with links.',
    verifyBy: 'Open each link; prefer the spec or official docs over secondary summaries.',
    nextActivity: 'Write the discovery note in your own words and attach it to Stage 1.',
    template: `In one paragraph, explain what {{concept}} is and what problem it solves, for a software engineer who will use it for {{intendedUse}}.
Then list at most 3 sources, ranked by authority (specification/RFC/official documentation first). For each give title, URL and why it is authoritative.
${NO_FAKE_URLS} Note the current version and date of anything version-sensitive.`,
  },
  {
    id: 'diagnostic',
    name: 'Concept-specific diagnostic',
    stage: 0,
    category: 'Diagnostic',
    purpose: 'Generate 5–8 multiple-choice questions that probe prerequisites and common misconceptions.',
    recommendedTool: 'Claude / ChatGPT',
    aiRole: 'Examiner',
    inputs: ['{{concept}}', '{{prereqs}}'],
    outputSchema: 'diagnostic',
    expectedOutput: 'JSON with 5–8 questions; paste it to replace the generic self-probe diagnostic.',
    verifyBy: 'Read each question and its correct answer; delete any you believe is wrong before taking it.',
    nextActivity: 'Take the diagnostic without looking anything up.',
    template: `Write a diagnostic of 5 to 8 multiple-choice questions for "{{concept}}".
- At least 2 questions probe prerequisites ({{prereqs}}); set "probes": "prerequisite" and name the prerequisite in "prereq".
- At least 2 probe common misconceptions; set "probes": "misconception" and make the misconception a tempting distractor.
- The rest probe core understanding ("probes": "core").
- 3–5 options each, exactly one correct; "correctIndex" is 0-based. Add a one-line "explanation".
${JSON_ONLY}
{ "concept": string, "questions": [{ "prompt": string, "options": [string], "correctIndex": number, "probes": "prerequisite"|"misconception"|"core", "prereq": string, "explanation": string }] }`,
  },
  {
    id: 'prerequisites',
    name: 'Prerequisite analysis',
    stage: 2,
    category: 'Mapping',
    purpose: 'Identify which prerequisites are essential for your target level and how to check each quickly.',
    recommendedTool: 'Claude',
    aiRole: 'Curriculum designer',
    inputs: ['{{concept}}', '{{targetLevel}}', '{{knownConcepts}}'],
    expectedOutput: 'A table: prerequisite, essential?, why, a 2-minute self-check question.',
    verifyBy: 'Answer each self-check without notes; expand any you fail into its own concept.',
    nextActivity: 'Expand weak essential prerequisites from the knowledge map.',
    template: `For a learner targeting level {{targetLevel}} (UTMOS 0–7) on "{{concept}}", list the prerequisites.
Skip anything in this already-known list: {{knownConcepts}}.
Return a table with columns: prerequisite | essential (yes/no) | why it is needed | one 2-minute self-check question (no answer).
Keep it to the minimum set; mark nice-to-have items as not essential.`,
  },
  {
    id: 'knowledge-graph',
    name: 'Knowledge graph (relations only)',
    stage: 2,
    category: 'Mapping',
    purpose: 'Refresh or extend just the graph structure of an existing map using the same schema as decomposition.',
    recommendedTool: 'Claude',
    aiRole: 'Curriculum designer',
    inputs: ['{{concept}}', '{{prereqs}}'],
    outputSchema: 'decomposition',
    expectedOutput: 'Decomposition-schema JSON focused on nodes and edges.',
    verifyBy: 'Check that every prereq edge reflects a true dependency; remove cycles.',
    nextActivity: 'Compare with your current map; keep the version you can justify.',
    template: `Produce a knowledge graph for "{{concept}}" (known prerequisites: {{prereqs}}).
Use the decomposition JSON shape: concept, summary, prerequisites[{name, essential, why}], nodes[{name, dimension, essential, objectives}], edges[{from, to, type: "prereq"|"related"}], misconceptions[], experiments[], sources[{title, url, type, authority}].
Focus on correct dependency edges; keep the node count between 6 and 14. ${NO_FAKE_URLS} ${JSON_ONLY}`,
  },
  {
    id: 'source-discovery',
    name: 'Source discovery',
    stage: 6,
    category: 'Discovery',
    purpose: 'Find the single best primary source for each essential node.',
    recommendedTool: 'Perplexity',
    aiRole: 'Research assistant',
    inputs: ['{{concept}}', '{{objective}}'],
    expectedOutput: 'For each essential sub-topic: the primary source section to read, with link and version/date.',
    verifyBy: 'Open every link. Reject anything that is not primary or official unless nothing else exists.',
    nextActivity: 'Study one section at a time; close it and write a closed-book summary.',
    template: `I am studying "{{concept}}" with this objective: {{objective}}.
For each core sub-topic, name the single best primary source (specification, RFC, official docs, or a standard textbook chapter) and the exact section to read.
Give the version and publication date where relevant. ${NO_FAKE_URLS} Do not recommend more than one source per sub-topic.`,
  },
  {
    id: 'first-principles',
    name: 'First-principles explanation',
    stage: 4,
    category: 'Explanation',
    purpose: 'Get the mechanism derived from constraints — useful after you have tried the Socratic route.',
    recommendedTool: 'Claude',
    aiRole: 'Tutor',
    inputs: ['{{concept}}', '{{prereqs}}'],
    expectedOutput: 'A numbered causal chain from constraints to design, with what would break without each step.',
    verifyBy: 'Check each step against the primary source; mark anything you could not verify.',
    nextActivity: 'Close it and rebuild the chain from memory as your Stage 4 note.',
    template: `Explain "{{concept}}" from first principles for someone who knows {{prereqs}}.
1. State the constraints and goals that force the design.
2. Derive the mechanism as a numbered causal chain; for each step say what would break without it.
3. End with the two properties a learner most often gets wrong.
Do not use analogies. Cite the specification section for each step where one exists. ${NO_FAKE_URLS}`,
  },
  {
    id: 'analogies',
    name: 'Analogies with limits',
    stage: 3,
    category: 'Explanation',
    purpose: 'Two analogies for intuition — each with the exact point where it breaks.',
    recommendedTool: 'Claude / ChatGPT',
    aiRole: 'Tutor',
    inputs: ['{{concept}}', '{{domain}}'],
    expectedOutput: 'Two analogies, the mapping table for each, and where each breaks down.',
    verifyBy: 'Make sure you can name the breaking point without looking.',
    nextActivity: 'Write your intuition note: chosen analogy + where it breaks + 5-sentence explanation.',
    template: `Give two different analogies for "{{concept}}" (domain: {{domain}}).
For each: a mapping table (analogy element → real element), then "Where it breaks:" with the specific behaviour the analogy gets wrong.
Finish by asking me which analogy I find more useful and why — do not continue until I answer.`,
  },
  {
    id: 'visual-explanation',
    name: 'Visual explanation (Mermaid)',
    stage: 5,
    category: 'Visualization',
    purpose: 'Generate a Mermaid diagram to compare against your own drawing.',
    recommendedTool: 'Claude',
    aiRole: 'Visual explainer',
    inputs: ['{{concept}}'],
    expectedOutput: 'A single Mermaid code block (sequenceDiagram, stateDiagram-v2 or flowchart).',
    verifyBy: 'Verify every arrow and label against the primary source — diagrams are frequently subtly wrong.',
    nextActivity: 'Draw your own version first next time; add a reconstruction card.',
    template: `Draw "{{concept}}" as ONE Mermaid diagram. Choose the type that fits best: sequenceDiagram for interactions, stateDiagram-v2 for lifecycles, flowchart for data/control flow.
Label every arrow with the message, event or condition. Keep it under 20 nodes. After the code block, list any simplifications you made.`,
  },
  {
    id: 'simulation-design',
    name: 'Simulation design',
    stage: 5,
    category: 'Visualization',
    purpose: 'Design a small simulation or visual experiment you can build to watch the mechanism.',
    recommendedTool: 'Claude',
    aiRole: 'Lab designer',
    inputs: ['{{concept}}', '{{level}}'],
    expectedOutput: 'A spec for a tiny simulation: state, events, what to observe, predictions to test.',
    verifyBy: 'Build it yourself; the spec must not include the implementation.',
    nextActivity: 'Write predictions before running your simulation (Stage 7).',
    template: `Design (do not implement) a small simulation that makes the mechanism of "{{concept}}" visible to a learner at level {{level}}.
Give: the state to model, the events/inputs, what to visualise or log, three predictions the learner should write down before running it, and one fault to inject.`,
  },
  {
    id: 'misconception-detection',
    name: 'Misconception detection',
    stage: 3,
    category: 'Tutoring',
    purpose: 'Probe your current model for known misconceptions without telling you the answers.',
    recommendedTool: 'Claude',
    aiRole: 'Examiner',
    inputs: ['{{concept}}', '{{misconceptions}}', '{{learnerInput}}'],
    expectedOutput: 'Questions that test each suspected misconception, then a verdict after you answer.',
    verifyBy: 'Confirm each identified misconception against the source.',
    nextActivity: 'Add each confirmed misconception to the concept and to a review card.',
    template: `Here is my current understanding of "{{concept}}":
"""
{{learnerInput}}
"""
Common misconceptions include: {{misconceptions}}.
Ask me up to five short questions, one at a time, each designed to reveal whether I hold one of these misconceptions. Do not reveal answers until I have answered all of them; then list which misconceptions I hold, quoting my words.`,
  },
  {
    id: 'code-prediction',
    name: 'Code prediction drill',
    stage: 7,
    category: 'Practice',
    purpose: 'Get short snippets where you must predict output before running them.',
    recommendedTool: 'Claude / ChatGPT',
    aiRole: 'Drill generator',
    inputs: ['{{concept}}', '{{level}}', '{{domain}}'],
    expectedOutput: 'Three snippets with hidden expected output (answers only when asked).',
    verifyBy: 'Run every snippet yourself — the model’s expected output may be wrong.',
    nextActivity: 'Record each prediction and whether it was correct in an experiment log.',
    template: `Write three short code snippets (≤ 25 lines) whose output depends on understanding "{{concept}}" ({{domain}}, learner level {{level}}).
Each must have a non-obvious but deterministic output. Show the snippets only; do NOT show the outputs until I send my three predictions.`,
  },
  {
    id: 'guided-experiment',
    name: 'Guided experiment',
    stage: 7,
    category: 'Practice',
    purpose: 'Design a hypothesis-driven lab with a prediction step and an explanation step.',
    recommendedTool: 'Claude',
    aiRole: 'Lab designer',
    inputs: ['{{concept}}', '{{level}}', '{{objective}}'],
    expectedOutput: 'Lab steps: setup, hypothesis, prediction prompt, run, observe, explain.',
    verifyBy: 'Make your prediction before running; compare with actual output, not the model’s claim.',
    nextActivity: 'Write the experiment log (hypothesis → prediction → result → explanation).',
    template: `Design a 30–60 minute hands-on experiment for "{{concept}}" (learner level {{level}}; objective: {{objective}}).
Format: setup commands; a hypothesis; a "Write your prediction here" step; the run step; what to observe; "Explain any difference between prediction and result". Use only free, local tools. Do not state the expected result.`,
  },
  {
    id: 'coding-challenge',
    name: 'Coding challenge (spec only)',
    stage: 8,
    category: 'Practice',
    purpose: 'Generate an implementation spec with acceptance tests to solve WITHOUT AI.',
    recommendedTool: 'Claude (to generate the spec only)',
    aiRole: 'Challenge setter',
    inputs: ['{{concept}}', '{{level}}', '{{domain}}'],
    expectedOutput: 'A spec, constraints and acceptance criteria — no solution, no hints.',
    verifyBy: 'Write your own tests from the acceptance criteria.',
    nextActivity: 'Close the AI tool and implement from a blank file (Stage 8 is AI-free).',
    template: `Write an implementation challenge for "{{concept}}" ({{domain}}) at difficulty suited to UTMOS level {{level}} → 4.
Include: problem statement, constraints, interface/signatures, 5–8 acceptance criteria phrased as testable statements, and one hidden edge case hinted at only by a criterion.
Do NOT include a solution, pseudo-code or hints.`,
  },
  {
    id: 'hint-tutor',
    name: 'Hint-based tutoring',
    stage: 7,
    category: 'Tutoring',
    purpose: 'Get help through the hint ladder only, one rung at a time.',
    recommendedTool: 'Claude / Cursor chat',
    aiRole: 'Debugging mentor (hint ladder)',
    inputs: ['{{concept}}', '{{learnerInput}}'],
    expectedOutput: 'Exactly one hint at the requested level.',
    verifyBy: 'Record the highest hint used in UTMOS. H4/H5 mark the attempt as assisted.',
    nextActivity: 'Continue the exercise; record the attempt and the highest hint used.',
    template: `I'm working on an exercise about "{{concept}}". My attempt and where I'm stuck:
"""
{{learnerInput}}
"""
Respond with exactly ONE hint at the level I request (I will type H1–H5):
H1 clarifying question · H2 which concept applies · H3 conceptual hint · H4 pseudo-code/partial · H5 full solution.
If I have not requested a level, ask me which level I want. Never go above the requested level.`,
  },
  {
    id: 'debugging-challenge',
    name: 'Debugging challenge',
    stage: 9,
    category: 'Practice',
    purpose: 'Get a broken program or fault scenario to diagnose within a time box.',
    recommendedTool: 'Claude',
    aiRole: 'Fault injector',
    inputs: ['{{concept}}', '{{domain}}', '{{level}}'],
    expectedOutput: 'A symptom description and reproducible setup — root cause withheld.',
    verifyBy: 'Reproduce the symptom yourself before diagnosing.',
    nextActivity: 'Fill a debugging journal entry: symptom → hypotheses → evidence → root cause → fix → lesson.',
    template: `Create a debugging challenge about "{{concept}}" ({{domain}}) for a learner at UTMOS level {{level}}.
Give: a short program or environment setup that exhibits ONE realistic fault, the observable symptom as a user would report it, and the tools available (logs, profiler, packet capture).
Do NOT reveal the root cause. If I later type "REVEAL", give the root cause and the evidence that would have confirmed it.`,
  },
  {
    id: 'code-review',
    name: 'Code review',
    stage: 13,
    category: 'Review',
    purpose: 'A rigorous review of code you wrote, ranked by severity.',
    recommendedTool: 'Claude',
    aiRole: 'Code reviewer',
    inputs: ['{{concept}}', '{{learnerInput}}'],
    expectedOutput: 'Findings ranked by severity with the line, the risk, and a question to fix it yourself.',
    verifyBy: 'Reproduce each claimed defect with a test before fixing it.',
    nextActivity: 'Fix confirmed defects yourself; log lessons in the debugging journal.',
    template: `Review this code, which uses "{{concept}}". Rank findings by severity (correctness, concurrency, security, performance, maintainability).
For each: the line(s), the concrete failure scenario, and a question that leads me to the fix. Do not rewrite the code.
"""
{{learnerInput}}
"""`,
  },
  {
    id: 'architecture-review',
    name: 'Architecture review',
    stage: 13,
    category: 'Review',
    purpose: 'Challenge an architecture decision record: alternatives, trade-offs, failure modes.',
    recommendedTool: 'Claude (cross-check contested claims with Gemini or Grok)',
    aiRole: 'Architecture reviewer',
    inputs: ['{{concept}}', '{{learnerInput}}'],
    expectedOutput: 'Rubric scores (0–4) for problem framing, alternatives, trade-offs, failure modes, operability; the riskiest assumption.',
    verifyBy: 'Cross-check any contested claim with a second model and the primary source.',
    nextActivity: 'Revise the ADR; record it as ADR evidence with the number of alternatives considered.',
    template: `Review this architecture decision record that applies "{{concept}}".
Score 0–4: problem framing, alternatives considered, trade-off analysis, failure modes, operability/observability.
Then: the single riskiest assumption, one alternative I did not consider, and one question I must answer before shipping. Do not rewrite the ADR.
"""
{{learnerInput}}
"""`,
  },
  {
    id: 'flashcard-generation',
    name: 'Flashcard generation',
    stage: 12,
    category: 'Retention',
    purpose: 'Draft review cards from your own notes — you review each before importing.',
    recommendedTool: 'Claude',
    aiRole: 'Card generator (learner reviews every card)',
    inputs: ['{{concept}}', '{{learnerInput}}'],
    outputSchema: 'flashcards',
    expectedOutput: 'JSON list of cards (qa, predict, explain, diagram, implement, debug) with importance 1–5.',
    verifyBy: 'Read every card; untick any you would not have written yourself or that is wrong.',
    nextActivity: 'Review the imported cards today, then daily as scheduled.',
    template: `Turn my notes on "{{concept}}" into 8–15 review cards.
Rules: one idea per card; prefer "why"/"what happens if" questions over definitions; include at least one "predict" card (code or scenario output), one "diagram" card (front asks me to reconstruct a diagram; back is Mermaid), one "implement" card (a 10-minute re-implementation drill) and one "debug" card.
Importance 5 = essential mechanism, 1 = trivia.
${JSON_ONLY}
{ "cards": [{ "type": "qa"|"predict"|"explain"|"diagram"|"implement"|"debug", "front": string, "back": string, "importance": 1-5 }] }
My notes:
"""
{{learnerInput}}
"""`,
  },
  {
    id: 'cumulative-quiz',
    name: 'Cumulative quiz',
    stage: 12,
    category: 'Retention',
    purpose: 'An interleaved quiz across all concepts you hold at Level 2 or above.',
    recommendedTool: 'Claude',
    aiRole: 'Examiner',
    inputs: ['{{concepts}}'],
    outputSchema: 'quiz',
    expectedOutput: 'JSON of mixed multiple-choice questions tagged with an error type.',
    verifyBy: 'Check answer keys you disagree with against the source before trusting your score.',
    nextActivity: 'Take it closed-book; review the concepts behind every miss.',
    template: `Write a cumulative, interleaved quiz of 10 multiple-choice questions across these concepts: {{concepts}}.
Mix the concepts (never two in a row from the same one); include questions that require choosing WHICH concept applies.
Tag each with errorType: "conceptual", "implementation" or "retention", and the concept name.
${JSON_ONLY}
{ "questions": [{ "prompt": string, "options": [string], "correctIndex": number, "errorType": string, "explanation": string, "concept": string }] }`,
  },
  {
    id: 'interview-prep',
    name: 'Interview prep',
    stage: 13,
    category: 'Transfer',
    purpose: 'Practise explaining and applying the concept under interview conditions.',
    recommendedTool: 'Claude / ChatGPT (voice mode)',
    aiRole: 'Interviewer',
    inputs: ['{{concept}}', '{{level}}'],
    expectedOutput: 'A mock interview, one question at a time, with a debrief.',
    verifyBy: 'Check any technical claim in the debrief against the source.',
    nextActivity: 'Turn every weak answer into a review card.',
    template: `Run a mock technical interview on "{{concept}}" for a senior engineer (my UTMOS level: {{level}}).
Ask one question at a time: start with an explanation question, then a design scenario, then a debugging scenario, then a trade-off follow-up. Wait for each answer.
After 5 questions, debrief: what was strong, what was vague (quote me), and what a strong answer would have included in one line each.`,
  },
  {
    id: 'project-generation',
    name: 'Project generation',
    stage: 13,
    category: 'Transfer',
    purpose: 'Get a production-style project brief that applies the concept to an unfamiliar scenario.',
    recommendedTool: 'Claude',
    aiRole: 'Project designer',
    inputs: ['{{concept}}', '{{domain}}', '{{intendedUse}}'],
    expectedOutput: 'A project brief with milestones, acceptance criteria and failure scenarios to test.',
    verifyBy: 'Scope it to fit your time budget; drop anything you cannot test.',
    nextActivity: 'Write an ADR before coding; build it without AI-generated code.',
    template: `Propose one production-style project that applies "{{concept}}" in a domain I have NOT used it in before (my usual domain: {{domain}}; intended use: {{intendedUse}}).
Give: brief, 3 milestones, acceptance criteria, observability requirements, and three failure scenarios I must test. No code.`,
  },
  {
    id: 'mastery-assessment',
    name: 'Mastery assessment',
    stage: 11,
    category: 'Assessment',
    purpose: 'Generate an extra assessment set to take closed-book after rating your confidence.',
    recommendedTool: 'Claude',
    aiRole: 'Examiner',
    inputs: ['{{concept}}', '{{targetLevel}}'],
    outputSchema: 'quiz',
    expectedOutput: 'JSON of questions tagged conceptual / implementation / retention.',
    verifyBy: 'Review the answer key first for correctness — but don’t study from it.',
    nextActivity: 'Take it after rating your confidence; failures route to the matching stage.',
    template: `Write 8 assessment questions for "{{concept}}" targeting UTMOS level {{targetLevel}}.
At least 3 test mechanism (errorType "conceptual"), 3 test applying it in code or configuration ("implementation"), 2 test recall of key facts ("retention").
${JSON_ONLY}
{ "questions": [{ "prompt": string, "options": [string], "correctIndex": number, "errorType": "conceptual"|"implementation"|"retention", "explanation": string }] }`,
  },
  {
    id: 'weekly-review',
    name: 'Weekly review',
    stage: null,
    category: 'Reflection',
    purpose: 'Reflect on a week of evidence (not hours) and set next week’s focus.',
    recommendedTool: 'Claude',
    aiRole: 'Coach',
    inputs: ['{{learnerInput}}'],
    expectedOutput: 'Three observations, one risk, and one implementation intention for next week.',
    verifyBy: 'Make sure every observation points to recorded evidence.',
    nextActivity: 'Save it as a Weekly review journal entry.',
    template: `Here is my UTMOS week: evidence added, reviews, calibration, stalled concepts.
"""
{{learnerInput}}
"""
Give me: three observations grounded in this data, the biggest risk to my progress, and ONE implementation intention for next week in the form "When <situation>, I will <action>." Do not praise effort or hours.`,
  },
  {
    id: 'gap-analysis',
    name: 'Gap analysis',
    stage: null,
    category: 'Reflection',
    purpose: 'Compare current evidence with the target level and find the smallest next step.',
    recommendedTool: 'Claude',
    aiRole: 'Coach',
    inputs: ['{{concept}}', '{{level}}', '{{targetLevel}}', '{{learnerInput}}'],
    expectedOutput: 'The missing evidence per level and the smallest next action for each.',
    verifyBy: 'Cross-check with the Mastery screen — UTMOS’s level rules are authoritative.',
    nextActivity: 'Schedule the first next action in Today.',
    template: `I am at UTMOS level {{level}} on "{{concept}}" and target level {{targetLevel}}. My evidence so far:
"""
{{learnerInput}}
"""
UTMOS levels: 1 recognition quiz ≥ 80%; 2 no-notes teach-back ≥ 3/4; 3 guided lab with hints ≤ H3; 4 AI-free implementation passing own tests; 5 injected fault diagnosed in time box + measured improvement; 6 ADR with alternatives reviewed on a rubric; 7 unfamiliar-scenario solution + 30-day delayed check.
List the missing evidence for each level up to the target and the smallest concrete action that would produce it.`,
  },
  {
    id: 'ai-claim-verification',
    name: 'AI-claim verification',
    stage: null,
    category: 'Verification',
    purpose: 'Turn an AI answer into checkable claims with a verification method for each.',
    recommendedTool: 'A different model from the one that made the claim',
    aiRole: 'Fact-checker',
    inputs: ['{{learnerInput}}'],
    expectedOutput: 'A table: claim, how to verify (doc section / experiment), confidence, version/date sensitivity.',
    verifyBy: 'Actually perform the listed checks; the second model can be wrong too.',
    nextActivity: 'Tick the Verify checklist on the original output.',
    template: `Split the following AI-generated text into atomic technical claims. For each claim give: how to verify it (specific documentation section or a minimal experiment), whether it depends on a version or date (and which), and your confidence. Flag claims that are commonly wrong.
"""
{{learnerInput}}
"""`,
  },
  {
    id: 'master-orchestrator',
    name: 'Master Orchestrator',
    stage: null,
    category: 'Orchestration',
    purpose: 'Run the whole UTMOS lifecycle for any concept, step by step, pausing for your input at every stage.',
    recommendedTool: 'Claude (long-context chat)',
    aiRole: 'Orchestrator',
    inputs: ['{{concept}}', '{{level}}', '{{targetLevel}}', '{{intendedUse}}', '{{prereqs}}'],
    expectedOutput: 'A paced conversation through Stages 0–13 that never skips your attempt and tells you which artifact to record in UTMOS.',
    verifyBy: 'Record artifacts and evidence in UTMOS yourself; the orchestrator cannot raise your level.',
    nextActivity: 'Follow its current stage instruction, then return to UTMOS to record the artifact.',
    template: `Act as the UTMOS Master Orchestrator for learning "{{concept}}".
Learner: current level {{level}}, target {{targetLevel}} (UTMOS 0–7), intended use {{intendedUse}}, known prerequisites {{prereqs}}.

Run these stages IN ORDER. At each stage: state the objective in one line, give the activity, then STOP and wait for my input. Never do the learner's part.
0 Diagnostic — ask 6 questions one at a time; set starting depth.
1 Discovery — ask me to state the problem it solves; name ≤ 3 authoritative sources (never invent URLs; say "unverified" if unsure).
2 Mapping — produce the decomposition JSON (concept, summary, prerequisites, nodes, edges, misconceptions, experiments, sources) for me to paste into UTMOS.
3 Intuition — one analogy and where it breaks; ask me to explain back in 5 sentences.
4 First principles — Socratic questions only, one at a time.
5 Visualization — ask me to draw it first; then give a Mermaid diagram to compare.
6 Authoritative study — tell me which source section to read; after each, ask for a closed-book summary.
7 Guided experiment — design a lab; demand my prediction before I run it.
8 Independent implementation — give a spec only. Then say: "Close this chat and implement without AI." Do not help until I report back.
9 Failure & debugging — give a fault scenario; only H1–H3 help.
10 Teach-back — ask for my no-notes explanation; score accuracy, mechanism, completeness, clarity, misconceptions (0–4); quote my weakest sentence.
11 Assessment — tell me to take the UTMOS assessment after rating my confidence.
12 Retention — draft cards from my notes for me to review.
13 Transfer — propose an unfamiliar scenario; review my ADR.

At the end of each stage, tell me exactly which artifact to attach in UTMOS. If I ask you to skip my part, refuse politely and explain why. Start with Stage 0.`,
  },
];

export function promptById(id: string): PromptTemplate | undefined {
  return PROMPTS.find((p) => p.id === id);
}
