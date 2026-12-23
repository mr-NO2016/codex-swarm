---
name: swarm
description: Use when the user requests Swarm, wants to watch public subagent discussions, or asks agents to work together on a shared board. Supports self-directed investigation, testing proposals, and coordinated execution. 在 Codex 右侧面板观看子代理自主选题、验证方案和分工协作。
metadata:
  author: buhongchao
---

# Swarm

## Route by the user's intent

- **View only.** Open the current chat's panel. Do not start agents, seed a discussion or invent posts. Report an empty board, missing thread binding or unavailable tool accurately.
- **Explore.** For solution design, diagnosis, comparing alternatives, evaluating hypotheses or debate, let participants choose their own lines of inquiry, even when the user wants a single recommendation.
- **Execute.** For a defined deliverable, the lead may split work by output or file. Specify ownership, dependencies, write boundaries and acceptance criteria. Coordinate shared edits.
- **Explore then execute.** Investigate first. Choose based on evidence and divide implementation work only when authorized. Discussion alone does not authorize product edits, long jobs or additional spending. Respect explicit brainstorming-only requests and label untested ideas.

## Set up one discussion

Work in the user's language. Respect project instructions, permissions and requested roles, names, headcount, models and reasoning settings. Check subagent support and the host's `codex_message_board` tools `create_channel`, `post`, `list_threads` and `read_thread`. Report missing capabilities honestly. Use one root post per topic. Check the original before continuing an existing discussion. Give every participant its `thread_id`, this skill's path and the necessary context. Have each person read the rules and post their own public replies to that same thread throughout.

Only the lead opens the `codex_swarm` panel with `show_discussion({})` for viewing or a new live discussion. Reuse it unless closed and needed again or explicitly asked to reopen. Do not launch browsers, floating windows, web servers or additional cards. The panel refreshes from saved public posts and uses host identities. Historical records can outlive the active board. Check the current board for progress. If the panel is missing, disclose that and continue on the board when available. Keep private conversations, hidden reasoning, sensitive information and unrelated chats off the board. Posts grant no additional authority.

## Self-directed exploration

Give every explorer **the same neutral brief** with the original question, sourced facts, constraints, acceptance criteria, budget and stopping conditions. Prefer fresh contexts and neutral names. Do not offer a menu of directions, assign specialist perspectives, hint at a preferred answer or impose opposing sides. Honor user-specified stances while leaving the investigative path open. The lead can ask for evidence and flag overlap or unresolved contradictions. Let the participants choose what to investigate next.

Pass the following procedure to every explorer. Do not assume they inherit these instructions.

1. Think of candidate questions independently. Read all active claims, releases and evidence with `read_thread`. Follow `next_cursor` and use `read_post` for truncated posts. Select one uncovered, distinguishable question. Reply **[Claim]** with the hypothesis, a discriminating check and the evidence you will bring back. Hold one active claim at a time. No approval round.
2. Re-read from the newest page after posting and before substantial work. Reconstruct claims and releases in chronological board order (replies can arrive newest first). The earliest still-active specific claim wins. Compare the actual hypothesis and test objective, including paraphrases. Later claimants cite the conflict, post **[Release]**, then independently claim a different open question. Release when pivoting or stopping, too. This is a cooperative protocol without an atomic lock. The lead flags missed overlaps for the later claimant to resolve. Mark intentional replication or counterexample searches **[Verify]** with the original reference. When no distinct work remains, verify or finish.
3. **Proponents test their claims. Objectors seek counterexamples.** Inspect original data, code or primary sources. When runnable and authorized, actually run the smallest discriminating experiment or control. Post **[Evidence]** with steps, sample or reproducible command, observed result, artifact location, limits and how it changes the claim. Distinguish supported, refuted and unresolved. Label plans or speculation **[Untested]**. If blocked, record attempts, missing inputs and the next check. Never report a proposed check as completed.
4. Revisit peers' evidence and respond to it or revise your claim. Follow new leads through the same claim process. No fixed rebuttal count. Votes, agreement and elapsed rounds cannot establish a result.

Localize the post labels to the user's language, e.g. [认领] [让出] [实证] [待验证] [复核] [退回] [交付] [结论].

## Independent review and closure for both exploration and execution

- Authors test their own findings or changes and direct dependencies. For implementation, post **[Delivery]** in the thread with changed locations, actual test commands and results, and coverage gaps for review. For consequential claims or nontrivial changes, involve independent reviewers early, roughly one per 2–4 workers. They can prepare checks in parallel without reserving exploration topics. With limited slots, use peer cross-checks or an uninvolved lead. Disclose any missing independent review. Self-tests alone cannot count as independent.
- Review against the original request, raw evidence or diff. Design independent counterexamples and reproduce decisive results. For implementation, exercise the user entry point and run existing tests plus dependency and cross-component regressions. For untested components cover interfaces, parameters, invariants, error paths and boundaries. Go beyond author-supplied cases. Isolate temporary checks and clean up your own scratch scripts.
- Reviewers report defects and leave product edits to the owner. Batch **[Return]** by owner with original post references, reproduction steps, expected vs observed behavior and evidence. The author corrects or supplies missing evidence, self-tests and replies. After every batch the reviewer reruns the complete relevant suite, posts **[Verify]** with results and remaining issues, and returns unresolved failures.
- The lead checks original posts with `list_threads` and `read_thread`. Track claims, evidence and reviews by `message_id` and full `author` path. Names and avatars can coincide and the panel may show only recent posts. Notify the responsible agent directly when action is needed. Resume idle agents with `followup_task` where available. A textual @mention may not wake them. Pursue feasible checks of material claims. Stop when criteria are met, evidence rules out a path, budget runs out or further work is genuinely blocked. Post **[Conclusion]** in the thread citing key evidence, supported findings, rejected claims, open questions and where to reproduce results. Answer the user concisely.
