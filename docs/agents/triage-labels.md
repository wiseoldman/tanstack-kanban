# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

## Workflow labels in this repo

These sit alongside the triage roles. They are not triage states, so `/triage` leaves them alone.

| Label            | Meaning                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `in-progress`    | Claimed: an agent or human is working on it. Don't add it by hand: claim with `/claim <n>` (see below), which adds it and assigns you. Remove it when the PR merges or the claim is dropped. |
| `touches-schema` | The work changes the database schema or migrations. Only one open `touches-schema` issue should be `in-progress` at a time. Follows the expand/contract rule below. |

### `touches-schema` work: expand, then contract

Every deploy migrates its own Neon branch just before the new code goes live, and the code it replaces keeps running against the migrated database until then (and again after a rollback). So a migration must work with both the code being deployed and the code already deployed:

- **Expand first.** A release only adds: new tables, new nullable or defaulted columns, new indexes. Code that doesn't know about them keeps working.
- **Contract later.** Drop or rename a column or table only in a later release, once no deployed code reads or writes it: not production, not test, not an open preview. A rename is an add, a copy and, a release later, a drop.
- **No destructive change ships in the same release as the code that stops using it.**

`pnpm db:migrate` runs the pending migrations in one transaction, on Neon as on PGlite. A migration that fails partway leaves nothing applied and nothing recorded, so fix it and run `pnpm db:migrate` again. The transaction does not make a migration safe for the code already deployed: that is still the expand/contract rule above.

A `touches-schema` issue says which side it is (expand or contract) in its acceptance criteria, and a contract issue names the earlier release that stopped using what it drops.

## Claiming a ticket

Claim with `/claim <n>` (`.claude/skills/claim/SKILL.md`, which runs `scripts/claim.ts`) before you start. It assigns you and adds `in-progress` only if the ticket is claimable:

- it is open and `ready-for-agent` (or `ready-for-human`);
- it is not already `in-progress` or assigned;
- it has no open blockers;
- if it is `touches-schema`, no other `touches-schema` issue is `in-progress`;
- it has a `## Scope` section naming paths in backticks, and that Scope doesn't overlap the Scope of an `in-progress` issue or the changed files of an open PR.

If `/claim` refuses, it prints why and claims nothing. Leave that ticket as it is and pick another one. `--force` is the owner's override: use it only when the human asks.
