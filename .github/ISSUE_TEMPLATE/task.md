---
name: Task
about: One piece of work for one branch and one PR.
labels: needs-triage
---

## What to build

<!-- The behaviour, from the user's side. Use the words from GLOSSARY.md. -->

## Scope

<!-- The files and folders this task may change, and what it must not touch.
     Agents stay inside this list, so parallel tasks don't edit the same files. -->

## Acceptance criteria

- [ ] 
- [ ] `pnpm check` passes

<!-- touches-schema only: keep one of these, delete both otherwise.
     Expand/contract rule: docs/agents/triage-labels.md.
- [ ] Expand: the migration only adds, so the code already deployed keeps working
- [ ] Contract: drops only what no deployed code has used since release vX.Y.Z
-->

