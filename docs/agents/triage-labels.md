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

| Label            | Meaning                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `in-progress`    | Claimed: an agent or human is working on it. Add it (and assign yourself) before you start, remove it when the PR merges or the claim is dropped. |
| `touches-schema` | The work changes the database schema or migrations. Only one open `touches-schema` issue should be `in-progress` at a time.                       |

A ticket is claimable when it is `ready-for-agent` (or `ready-for-human`), not `in-progress`, and has no open blockers.
