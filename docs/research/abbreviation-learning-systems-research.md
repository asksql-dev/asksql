# Abbreviation Learning Systems Research for AskSQL

## Context

AskSQL is a NL-to-SQL tool where users type plain English questions, and the system needs to map human words to abbreviated database column names (e.g., "customer" -> "CUST", "transaction" -> "TXN"). This document researches the best learning systems and theories for building an abbreviation learning system that LEARNS and IMPROVES over time from user interactions.

**Notable Prior Art:** The "Columbo" system (2025) and "NameGuess" research directly address the problem of expanding abbreviated column names for tabular data. Columbo uses LLM-based chain-of-thought reasoning with context and rules. NameGuess created a training dataset of 384K abbreviated-expanded column pairs. The AcX system maintains an Expansion Database associating each acronym-expansion pair with document context. These systems validate that abbreviation expansion is a recognized NLP research problem with active work.

---

## 1. Feedback Loop Learning Systems

### How It Works Conceptually

Recommendation systems (Netflix, Google, YouTube) operate on a continuous cycle:
1. **Observe** user behavior (clicks, dwell time, purchases)
2. **Update** the model based on that behavior
3. **Recommend** new items based on the updated model
4. **Repeat** -- the recommendations influence future behavior, creating a feedback loop

The system alternates between making recommendations, collecting user responses, and retraining. Search engines like Google use click-through rates, dwell time, and query reformulations as signals that a result was good or bad.

### Application to AskSQL Abbreviation Learning

The feedback loop for AskSQL would work as follows:
1. User types "show me customer transactions"
2. System maps "customer" -> "CUST" and "transactions" -> "TXN"
3. If the query **succeeds** (returns results, user doesn't complain), the mapping is reinforced
4. If the query **fails** or user reformulates, the mapping is weakened
5. Over time, successful mappings get stronger and bad ones get weaker

**Key insight from research:** The "exploration vs. exploitation" tradeoff is critical. Too much exploitation (always using the same mapping) means you never discover better ones. Too much exploration (trying random mappings) annoys users. The system needs to balance both.

### Pros and Cons

| Pros | Cons |
|------|------|
| Continuous improvement without explicit labeling | Risk of "echo chambers" -- reinforcing wrong mappings |
| Works with natural user behavior | Requires significant traffic volume to work well |
| Well-understood from industry practice | Degenerate loops can compromise quality |
| Low user friction | Need careful design to avoid homogenizing behavior |

### Implementation Complexity: **Medium**
Requires event logging, a scoring mechanism, and periodic model updates. No complex ML infrastructure needed for the basic version.

---

## 2. Active Learning

### How It Works Conceptually

Active learning is a technique where the system **selectively asks users for feedback** on cases where it is most uncertain. Instead of labeling everything, the system identifies the data points near its "decision boundary" (where it is least confident) and asks a human to resolve those specific cases.

Three key query strategies:
- **Uncertainty Sampling**: Ask about cases where the model's confidence is lowest (e.g., "Did you mean CUST_NM or CUST_NO when you said 'customer name'?")
- **Query by Committee**: Maintain multiple mapping hypotheses and ask when they disagree
- **Stream-based Selective Sampling**: Evaluate each new query in real-time and decide whether to ask or guess

### Application to AskSQL Abbreviation Learning

When AskSQL encounters an ambiguous abbreviation mapping:
- If confidence > 90%: Use the mapping silently
- If confidence 50-90%: Use the mapping but show it to the user ("I interpreted 'customer' as CUST. Is that right?")
- If confidence < 50%: Ask the user directly ("Which column did you mean: CUST_NM, CUST_NO, or CUST_ID?")

The key principle is: **only bother the user when the system genuinely doesn't know**, and use those answers to improve future performance. This achieves high accuracy with minimal user disruption.

### Pros and Cons

| Pros | Cons |
|------|------|
| Achieves high accuracy with very few labeled examples | Requires careful UX design to avoid annoying users |
| Targets exactly where the model is weakest | Need a good uncertainty estimation mechanism |
| Users feel the system is learning from them | Too many questions can reduce user trust |
| Significantly reduces labeling cost vs. full supervision | Cold start -- early on, everything is uncertain |

### Implementation Complexity: **Medium**
Requires a confidence scoring mechanism and a UX for asking questions. The core algorithm is straightforward: track confidence per mapping and ask when below threshold.

---

## 3. Reinforcement Learning from Human Feedback (RLHF)

### How It Works Conceptually

RLHF is a three-step process:
1. **Generate multiple outputs**: The model produces several candidate responses
2. **Collect human preferences**: Humans rank or rate which output is better
3. **Train a reward model**: A separate model learns to predict human preferences
4. **Optimize**: The main model is tuned to maximize the reward model's score

The key insight is that instead of defining rules for "good" output, you train a model to learn what humans consider good from examples of their preferences.

### Application to AskSQL Abbreviation Learning

A simplified RLHF for AskSQL:
1. When the system is uncertain, present 2-3 mapping options to the user (e.g., "customer" could map to CUST_NM, CUST_ID, or CUST_TYP)
2. User selects the correct one (this is the "human feedback")
3. Train a simple reward model that learns: given the word "customer" in this context (followed by "name"), CUST_NM gets a high reward
4. Over time, the reward model learns contextual abbreviation patterns

**Simplified version for AskSQL:** Instead of a full reward model, maintain a simple scoring table: each (word, column) pair gets a score that increases when selected and decreases when rejected. This captures the essence of RLHF without the ML complexity.

### Pros and Cons

| Pros | Cons |
|------|------|
| Captures nuanced preferences | Full RLHF is very complex to implement |
| Learns context-dependent mappings | Requires substantial user interaction data |
| Industry-proven approach (ChatGPT, etc.) | Reward model can learn biases |
| Can handle subjective/ambiguous cases | Overkill for a lookup/mapping problem |

### Implementation Complexity: **High** (full) / **Low** (simplified scoring table)
Full RLHF requires ML infrastructure. The simplified version (scoring table with user selection feedback) is trivial to implement and captures 80% of the value.

---

## 4. Implicit vs. Explicit Feedback

### How It Works Conceptually

**Explicit feedback**: User directly tells you something (thumbs up/down, ratings, corrections).
- Precise but sparse (only 1-3% of users provide it)
- Higher quality signal

**Implicit feedback**: You infer from user behavior without asking.
- Abundant (every user generates it)
- Noisier but higher volume
- Examples: query success/failure, session duration, reformulations, result clicks

Best practice from research: **Use a hybrid approach** -- combine implicit signals (abundant, automatic) with occasional explicit feedback (precise, rare) to calibrate the model.

### Application to AskSQL Abbreviation Learning

**Implicit signals AskSQL can capture:**
- Query executed successfully (returned results) -> positive signal for all mappings used
- Query returned zero results -> negative signal (mapping may be wrong)
- User reformulated the query -> the original mapping was likely wrong
- User accepted the SQL and ran it -> strong positive signal
- User modified the generated SQL before running -> the modified parts had wrong mappings
- Time between query and next action -> long pause might indicate confusion
- User ran the same query with different wording -> learning synonym patterns

**Explicit signals AskSQL can capture:**
- User corrects a mapping ("No, I meant CUST_NM not CUST_ID")
- User confirms a suggestion ("Yes, that's right")
- Admin defines a mapping in settings
- Thumbs up/down on generated SQL

### Pros and Cons

| Pros | Cons |
|------|------|
| Implicit: No user effort required | Implicit: Noisy, ambiguous signals |
| Implicit: Available for every query | Implicit: Hard to distinguish "good" from "not bad" |
| Explicit: High precision | Explicit: Very sparse data |
| Hybrid: Best of both worlds | Hybrid: More complex to implement |

### Implementation Complexity: **Low** (implicit) / **Medium** (hybrid)
Implicit feedback requires logging query outcomes. Explicit feedback requires a UI for corrections. The hybrid approach needs a weighting mechanism to combine both signals.

---

## 5. Knowledge Graph / Ontology Learning

### How It Works Conceptually

Knowledge graphs represent knowledge as entities and relationships (subject-predicate-object triples). Systems like Wikidata learn new relationships through:
- **Community contribution**: Users add and edit relationships
- **Automated extraction**: NLP systems extract relationships from text
- **Inference/reasoning**: Derive new relationships from existing ones (if A is-a B and B has-property C, then A has-property C)
- **Schema evolution**: The ontology itself evolves as new patterns emerge

Enterprise knowledge graphs help break down data silos by connecting concepts across organizational units.

### Application to AskSQL Abbreviation Learning

Build an abbreviation knowledge graph:
- **Entities**: Natural language words ("customer", "name", "transaction") and database columns (CUST_NM, TXN_ID)
- **Relationships**: "maps-to", "abbreviation-of", "synonym-of", "related-to"
- **Inference**: If "customer" maps-to "CUST" and "CUST_NM" contains "CUST", then "customer name" likely maps-to CUST_NM
- **Schema evolution**: New abbreviation patterns are added as they're discovered

This enables transitive reasoning: if the system knows "cust" = "customer" and "customer" = "client", it can infer "client" maps to CUST columns too.

### Pros and Cons

| Pros | Cons |
|------|------|
| Rich semantic relationships | Complex to build and maintain |
| Enables reasoning and inference | Requires ontology design expertise |
| Reusable across different databases | Can become stale if not maintained |
| Supports transitive discovery of mappings | Over-engineering risk for simple mappings |

### Implementation Complexity: **High**
Requires graph database or graph data structure, ontology design, and inference rules. Better suited as a long-term enhancement than an initial implementation.

---

## 6. Few-Shot Learning and In-Context Learning

### How It Works Conceptually

Few-shot learning allows LLMs to learn new tasks from just a few examples provided in the prompt. The transformer's self-attention mechanism identifies patterns between the examples and applies them to new inputs. No model weights are updated -- the learning happens entirely through the prompt context.

Key aspects:
- **Zero-shot**: No examples, just instructions ("Expand this abbreviation: CUST")
- **One-shot**: One example ("CUST = Customer. Now expand: TXN")
- **Few-shot**: 3-5 examples showing the pattern

### Application to AskSQL Abbreviation Learning

This is directly applicable to AskSQL's LLM-based approach:
1. When the system needs to expand an abbreviation it hasn't seen before, include known mappings as few-shot examples in the prompt:
   ```
   Known mappings for this database:
   CUST = Customer
   TXN = Transaction
   AMT = Amount

   Now map: "show me the PROD_DESC for each CUST"
   ```
2. As more mappings are confirmed, the few-shot examples improve, creating a virtuous cycle
3. The LLM's pre-trained knowledge of abbreviation patterns (from its training data) provides a strong baseline

**Key insight**: AskSQL already uses an LLM. By dynamically constructing few-shot prompts from confirmed mappings, the system gets better over time without any model training -- just better prompts.

### Pros and Cons

| Pros | Cons |
|------|------|
| No model training required | Limited by context window size |
| Leverages LLM's existing knowledge | Quality depends on example selection |
| Immediately effective with just 1-3 examples | Not persistent -- "learning" is per-request |
| Easy to implement and iterate | Can be expensive (more tokens = more cost) |

### Implementation Complexity: **Low**
Just requires maintaining a list of confirmed mappings and including relevant ones in the LLM prompt. This is the simplest approach and can be implemented immediately.

---

## 7. Collaborative Filtering

### How It Works Conceptually

Collaborative filtering makes predictions based on the collective behavior of many users. If users A and B have similar preferences, and A likes something B hasn't seen, recommend it to B. Cross-domain collaborative filtering extends this across organizations.

Key approaches:
- **User-based CF**: "Users similar to you also mapped X to Y"
- **Item-based CF**: "This abbreviation is similar to ones that map to X"
- **Cross-domain transfer**: Knowledge from one domain helps bootstrap another

Research shows that transfer collaborative filtering can learn from source domains and apply knowledge to target domains, with consensus regularization ensuring predictions remain consistent.

### Application to AskSQL Abbreviation Learning

- **Within-company**: If user A mapped "customer" -> CUST_NM and user B asks about "customer", suggest CUST_NM
- **Cross-company**: If 100 companies all have a column "CUST" that maps to "customer", use that as a strong prior for company 101
- **Industry-specific**: Financial services companies might share abbreviation patterns (ACT = Account) that differ from healthcare (ACT = Activity)
- **Privacy-preserving sharing**: Share aggregated patterns (not individual queries) -- e.g., "CUST abbreviation expands to 'customer' with 95% confidence across 200 organizations"

### Pros and Cons

| Pros | Cons |
|------|------|
| Leverages collective intelligence | Privacy concerns with cross-company sharing |
| Solves cold-start for new customers | Different companies may use same abbreviation differently |
| Gets better with more users | Requires multi-tenant architecture |
| Industry-specific patterns emerge naturally | Domain conflicts (CUST = Customer vs. Custody) |

### Implementation Complexity: **Medium** (within-company) / **High** (cross-company)
Within-company is just a shared mapping table. Cross-company requires aggregation, privacy controls, and conflict resolution.

---

## 8. Bayesian Learning / Confidence-Based Systems

### How It Works Conceptually

Bayesian learning starts with a prior belief and updates it as new evidence arrives. The **Beta-Bernoulli model** is particularly elegant for binary outcomes (mapping is correct / incorrect):

- **Prior**: Start with Beta(alpha=1, beta=1) -- uniform prior, meaning you have no idea if the mapping is right
- **Evidence**: Each time the mapping succeeds, increment alpha. Each time it fails, increment beta.
- **Posterior**: Beta(alpha + successes, beta + failures)
- **Confidence**: The mean of the posterior is alpha / (alpha + beta), and the variance shrinks as you accumulate more evidence

The update rule is simple addition -- no complex math needed. After 50 successes and 2 failures, the confidence is 50/52 = 96.2%, and you can be very confident in that mapping.

### Application to AskSQL Abbreviation Learning

For each (word, column) mapping pair, maintain a Beta distribution:
```
mapping: "customer" -> "CUST_NM"
alpha: 1 (prior) + 47 (successes) = 48
beta:  1 (prior) + 3 (failures) = 4
confidence: 48 / 52 = 92.3%
evidence_count: 50
```

Decision rules based on confidence:
- **confidence > 0.9 AND evidence > 10**: Use automatically, no confirmation needed
- **confidence > 0.7 OR evidence < 10**: Use but show to user for confirmation
- **confidence < 0.7**: Ask user to choose
- **confidence < 0.3 AND evidence > 10**: Remove mapping (it's probably wrong)

This naturally handles:
- **New mappings** (low evidence): Cautious, asks for confirmation
- **Proven mappings** (high evidence, high confidence): Silent automatic use
- **Controversial mappings** (high evidence, medium confidence): Some users confirm, some reject -- stays in "ask" mode
- **Wrong mappings** (high evidence, low confidence): Automatically pruned

### Pros and Cons

| Pros | Cons |
|------|------|
| Mathematically principled | Requires choosing good priors |
| Simple update rule (just addition) | Binary success/fail may oversimplify |
| Natural uncertainty quantification | Doesn't capture context (same word, different meanings) |
| Graceful cold-start handling | Need to define what counts as "success" and "failure" |
| Confidence grows with evidence | Doesn't handle concept drift well (abbreviation changes over time) |

### Implementation Complexity: **Low**
Just two numbers per mapping (alpha, beta). Update with simple addition. No ML infrastructure needed. Can be stored in a regular database table.

---

## Recommended Top 3 Approaches (in Priority Order)

### Priority 1: Bayesian Confidence Scoring with Implicit Feedback (Combines #8 + #4)

**Why first:** This is the foundation everything else builds on. It provides the confidence scores that drive all other decisions (when to ask, when to auto-apply, when to discard). It's simple to implement and immediately useful.

**Practical Design:**

```
Table: abbreviation_mappings
- id: UUID
- natural_word: VARCHAR       -- e.g., "customer"
- column_name: VARCHAR        -- e.g., "CUST_NM"
- database_id: VARCHAR        -- which database this applies to
- alpha: FLOAT (default 1.0)  -- success pseudo-count
- beta: FLOAT (default 1.0)   -- failure pseudo-count
- last_updated: TIMESTAMP
- source: ENUM('implicit', 'explicit', 'system')

View: mapping_confidence AS
  SELECT *,
    alpha / (alpha + beta) AS confidence,
    alpha + beta - 2 AS evidence_count
  FROM abbreviation_mappings
```

**Implicit feedback signals to capture:**

| Signal | Alpha change | Beta change |
|--------|-------------|-------------|
| Query returned results | +1.0 | -- |
| Query returned zero results | -- | +1.0 |
| User accepted generated SQL | +2.0 | -- |
| User modified the mapping in SQL | -- | +3.0 |
| User explicitly confirmed mapping | +5.0 | -- |
| User explicitly rejected mapping | -- | +5.0 |

**Decision engine:**
```
function decide(word, candidates):
    best = candidates.sort_by(confidence).first

    if best.confidence > 0.9 AND best.evidence_count > 10:
        return AutoApply(best)

    if best.confidence > 0.7:
        return ApplyWithHint(best)  // "I mapped 'customer' to CUST_NM"

    if candidates.length > 1:
        return AskUser(candidates)  // "Did you mean CUST_NM or CUST_ID?"

    return AskUser(best)  // "Is 'customer' = CUST_NM correct?"
```

**Implementation effort:** 1-2 days. One database table, a few event handlers, and decision logic.

---

### Priority 2: Few-Shot Learning with Dynamic Prompt Construction (Approach #6)

**Why second:** AskSQL already uses an LLM. By feeding confirmed (high-confidence) mappings as few-shot examples into the prompt, the LLM immediately benefits from all learned mappings. This is the fastest path to making the LLM "smarter" about a specific customer's database.

**Practical Design:**

```
function buildAbbreviationContext(database_id, user_query):
    // Get high-confidence mappings for this database
    confirmed = SELECT natural_word, column_name, confidence
                FROM abbreviation_mappings
                WHERE database_id = ?
                  AND confidence > 0.85
                  AND evidence_count > 5
                ORDER BY evidence_count DESC
                LIMIT 50

    // Select the most relevant ones to the current query
    relevant = confirmed.filter(m =>
        user_query.contains(m.natural_word) OR
        semantic_similarity(m.natural_word, query_words) > 0.7
    )

    // Build few-shot prompt section
    return """
    Known abbreviation mappings for this database (confirmed by users):
    ${relevant.map(m => `${m.natural_word} -> ${m.column_name} (${m.confidence}% confident)`).join('\n')}

    Use these mappings when generating SQL. If you encounter a word not in
    this list, use your best judgment based on the patterns above.
    """
```

**Key design decisions:**
- Only include high-confidence mappings (avoid polluting the prompt with uncertain ones)
- Prioritize mappings relevant to the current query (using keyword matching or embeddings)
- Limit to ~50 mappings to manage token costs
- Include confidence scores so the LLM can weight them appropriately

**Virtuous cycle:**
1. LLM uses few-shot mappings to generate better SQL
2. Better SQL leads to more successful queries
3. Successful queries increase confidence in the mappings
4. Higher-confidence mappings are included in future prompts
5. Go to step 1

**Implementation effort:** 1 day. Query the confidence table, format as prompt context, inject into existing LLM prompt.

---

### Priority 3: Active Learning with Confidence-Driven Questioning (Approach #2)

**Why third:** Once you have confidence scores (#1) and few-shot learning (#2), active learning is the strategy that ties them together -- it's the decision layer that determines WHEN to ask the user for help and WHAT to ask about.

**Practical Design:**

```
// Three-tier interaction model

Tier 1: SILENT (confidence > 0.9, evidence > 10)
  - Apply mapping automatically
  - Log for implicit feedback
  - No user interaction needed

Tier 2: TRANSPARENT (confidence 0.5-0.9, OR evidence < 10)
  - Apply the best mapping
  - Show a subtle indicator: "I interpreted 'customer' as CUST_NM [change]"
  - If user clicks [change], show alternatives
  - Whether user changes or accepts, update confidence scores

Tier 3: ASK (confidence < 0.5, OR multiple candidates with similar confidence)
  - Present options inline: "Which column matches 'customer'?"
    [ ] CUST_NM (Customer Name)
    [ ] CUST_ID (Customer ID)
    [ ] CUST_TYP (Customer Type)
  - User selection provides strong explicit feedback (+5 alpha)
  - Non-selected options get moderate negative feedback (+2 beta)
```

**Smart question selection (to minimize user annoyance):**
```
function shouldAskAbout(mapping):
    // Don't ask about the same mapping more than once per session
    if askedInThisSession(mapping): return false

    // Don't ask more than 2 questions per query
    if questionsThisQuery >= 2: return false

    // Prioritize high-impact uncertainties
    // (mappings that appear in many queries but have low confidence)
    impact = mapping.query_frequency * (1 - mapping.confidence)
    return impact > THRESHOLD
```

**Batch learning opportunity:** At end of day/week, identify the top 10 most uncertain mappings across all users and present them to an admin:
```
"These abbreviations are causing the most confusion. Can you confirm?"
1. "status" -> STAT_CD (60% confident, appeared in 45 queries)
2. "date" -> EFF_DT vs CRT_DT (50/50 split, appeared in 38 queries)
3. "amount" -> AMT vs TOT_AMT (55% confident, appeared in 31 queries)
```

**Implementation effort:** 2-3 days. UI components for the three tiers, question throttling logic, and the admin dashboard for batch resolution.

---

## Summary Comparison

| Approach | Applicability | Complexity | Immediate Value | Long-term Value |
|----------|--------------|------------|-----------------|-----------------|
| 1. Feedback Loops | High | Medium | Medium | High |
| 2. Active Learning | **Very High** | Medium | **High** | **High** |
| 3. RLHF | Medium | High/Low | Low | Medium |
| 4. Implicit/Explicit Feedback | **Very High** | Low | **High** | **High** |
| 5. Knowledge Graphs | Medium | High | Low | High |
| 6. Few-Shot Learning | **Very High** | **Low** | **Very High** | **High** |
| 7. Collaborative Filtering | Medium | Medium/High | Low | High |
| 8. Bayesian Confidence | **Very High** | **Low** | **High** | **Very High** |

## Implementation Roadmap

**Week 1:** Implement Bayesian Confidence Scoring (#1 priority)
- Create the mapping table with alpha/beta scores
- Add event logging for implicit feedback signals
- Implement the confidence calculation and decision engine

**Week 2:** Implement Few-Shot Prompt Enhancement (#2 priority)
- Build the dynamic prompt constructor
- Select relevant high-confidence mappings per query
- Integrate into the existing LLM prompt pipeline

**Week 3:** Implement Active Learning UX (#3 priority)
- Build the three-tier interaction model (Silent / Transparent / Ask)
- Add question throttling to avoid annoying users
- Create the admin batch resolution dashboard

**Week 4+:** Iterate and enhance
- Add collaborative filtering within organization (shared mappings across users)
- Build simple knowledge graph for synonym/relationship inference
- Consider cross-company abbreviation patterns (with privacy controls)

---

## Sources

- [Handling Feedback Loops in Recommender Systems](https://towardsdatascience.com/handling-feedback-loops-in-recommender-systems-deep-bayesian-bandits-e83f34e2566a/)
- [Navigating the Feedback Loop in Recommender Systems](https://dl.acm.org/doi/10.1145/3604915.3610246)
- [Netflix Recommendation Research](https://research.netflix.com/research-area/recommendations)
- [Active Learning in Machine Learning Guide](https://encord.com/blog/active-learning-machine-learning-guide/)
- [Active Learning - Wikipedia](https://en.wikipedia.org/wiki/Active_learning_(machine_learning))
- [Active Learning and Human Feedback for LLMs](https://intuitionlabs.ai/articles/active-learning-hitl-llms)
- [RLHF Explained - AWS](https://aws.amazon.com/what-is/reinforcement-learning-from-human-feedback/)
- [Illustrating RLHF - Hugging Face](https://huggingface.co/blog/rlhf)
- [RLHF - IBM](https://www.ibm.com/think/topics/rlhf)
- [Explicit and Implicit LLM User Feedback Guide](https://www.nebuly.com/blog/explicit-implicit-llm-user-feedback-quick-guide)
- [Beyond Explicit and Implicit Feedback](https://arxiv.org/html/2502.09869v1)
- [Implicit vs Explicit Feedback in ML](https://ai-r.com/blog/not-all-sources-are-created-equal-explicit-vs-implicit-feedback-in-machine-learning)
- [Knowledge Graph - IBM](https://www.ibm.com/think/topics/knowledge-graph)
- [Knowledge Graph - Wikipedia](https://en.wikipedia.org/wiki/Knowledge_graph)
- [Wikidata AI Vectors](https://diginomica.com/wikidata-adds-ai-vectors-graph-and-knowledge-bases-heres-why)
- [Few-Shot Prompting Guide](https://www.promptingguide.ai/techniques/fewshot)
- [In-Context Learning - Ludwig](https://ludwig.ai/latest/user_guide/llms/in_context_learning/)
- [Cross-Domain Collaborative Filtering Survey](https://www.researchgate.net/publication/221416916_Cross-Domain_Collaborative_Filtering_A_Brief_Survey)
- [Collaborative Filtering - Wikipedia](https://en.wikipedia.org/wiki/Collaborative_filtering)
- [Bayesian Updating in Practice](https://www.numberanalytics.com/blog/bayesian-updating-in-practice)
- [Beta-Bernoulli Conjugate Pair](https://chenghanyang728.medium.com/bayesian-belief-updating-made-easy-the-beta-bernoulli-conjugate-pair-2c9800922f04)
- [Bayesian Inference for Beta-Bernoulli Models](https://gregorygundersen.com/blog/2020/08/19/bernoulli-beta/)
- [Columbo: Expanding Abbreviated Column Names](https://arxiv.org/abs/2508.09403)
- [NameGuess: Column Name Expansion](https://openreview.net/forum?id=AfEowGM3qG)
- [AcX: System for Acronym Expansion](https://www.vldb.org/pvldb/vol15/p2530-pereira.pdf)
