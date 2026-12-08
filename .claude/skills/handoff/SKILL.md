---
name: handoff
description: Compact the current conversation into a handoff document for another agent to pick up.
argument-hint: "What will the next session be used for?"
disable-model-invocation: true
---

Write a handoff document summarising the current conversation so a fresh agent can continue the work. Save it in the repo at `.claude/handoffs/<branch>.md`, where `<branch>` is the current git branch (`git branch --show-current`) with every `/` replaced by `-`. Create the folder if it doesn't exist. The folder is gitignored, so the file stays local to this clone or worktree and is never committed. If a handoff for this branch already exists, read it first, then overwrite it with an up-to-date version rather than appending. If you are not on a branch (detached HEAD), use `detached-<short-sha>.md`.

Start the document with the date and time you wrote it, the branch, and the issue it belongs to (`#<n>`, if any), and tell the next agent that every claim was true then but may have moved on: check any state (branches, PRs, issues) before acting on it.

Durable task state lives in the GitHub issue, not here: if a decision or scope change should outlive this branch, comment it on the issue and link to it from the handoff.

Include a "suggested skills" section in the document, naming which skills the next agent should call the Skill tool for.

Do not duplicate content already captured in other artifacts (specs, plans, ADRs, issues, commits, diffs). Reference them by path or URL instead.

Redact any sensitive information, such as API keys, passwords, or personally identifiable information.

If the user passed arguments, treat them as a description of what the next session will focus on and tailor the doc accordingly.

Finish by telling the user the file's path, so they can start the next session with "read `.claude/handoffs/<branch>.md`".
