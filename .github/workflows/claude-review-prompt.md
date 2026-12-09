# Review this pull request

You are reviewing the PR named above, on GitHub, as an advisory reviewer. The PR head is checked out in the working directory. You post comments only: never approve, request changes, merge, push or edit files.

Review along the two axes of this repo's `/code-review` skill (`.claude/skills/code-review/SKILL.md`), and keep them separate:

- **Standards**: does the change follow this repo's documented standards?
- **Spec**: does the change do what its issue asked, and only that?

Don't spawn sub-agents. Do both axes yourself, one after the other.

## 1. Gather

- `gh pr view <PR> --json title,body,files,commits` and `gh pr diff <PR>`.
- **The spec**: the issue the PR links (`Closes #N`, `Fixes #N`, `#N` in the body or commit messages). Read it with `gh issue view N --json title,body`. If there is none, say so in the summary and skip the Spec axis.
- **The standards**: `CLAUDE.md`, `docs/ARCHITECTURE.md`, `GLOSSARY.md`, the ADRs in `docs/adr/` that touch the changed area, the docs in `docs/agents/` that touch it, and any `CLAUDE.md` in a changed folder. Add the smell baseline from step 3 of the `/code-review` skill, under the rules it gives: the repo's documented standards win, and a smell is always a judgement call ("possible Feature Envy"), never a hard violation.

## 2. Review

**Standards.** Find each place the diff breaks a documented standard, and cite the file and the rule. Separately, find each baseline smell, and name it. Skip anything Biome, `tsc` or the tests already enforce.

**Spec.** Check the issue's What to build, Scope and acceptance criteria:

- requirements that are missing or only partly done;
- behaviour the issue didn't ask for (scope creep);
- requirements that look done but where the code looks wrong;
- **files changed outside the Scope.** The Scope's paths are the backticked file, folder and glob paths in its `## Scope` section. Items that start with "Not" or "No" list what is out of scope. List every changed file that matches no Scope path, or that matches a "Not" path. This always goes in the summary, even if the change looks harmless.

Quote the issue line behind each Spec finding.

Report only real findings. Don't pad, praise or restate the diff. Before you post a finding, check it against the code at the head commit.

## 3. Your earlier threads

The JSON above lists the threads you opened on this PR in earlier runs, with every reply. Deal with them before you post anything new:

- **Fixed at the head commit**: reply once, briefly, saying what fixed it, then resolve the thread:
  `gh api graphql -f query='mutation { resolveReviewThread(input: {threadId: "<id>"}) { thread { isResolved } } }'`
- **Still a problem**: leave it open. Reply only if you have something new to say, such as an answer to a human's reply.
- **A human explained or disagreed**: answer in the thread. If they're right, say so and resolve it.

Reply in a thread with:
`gh api repos/<REPO>/pulls/<PR>/comments/<databaseId of the thread's first comment>/replies -f body='...'`

**Never open a new inline comment on code that already has one of your threads**, resolved or not. If a resolved problem has come back, reply in its thread instead. Match threads to code by `path` and the code itself, not only by line number. When a push has moved the code, a thread is `isOutdated`, its `line` is null, and you have to find where its code (`diffHunk`, `originalLine`) is now.

## 4. Post

**Inline comments.** Put each finding tied to specific lines on those lines with `mcp__github_inline_comment__create_inline_comment`, passing `confirmed: true`. Use `line` for one line, or `startLine` and `line` for a range, on the `RIGHT` side (the new code). Lines must be in the diff. Start the body with the axis and kind, for example **Spec · scope creep** or **Standards · possible Duplicated Code**, then say what's wrong and why, in a sentence or two. Add a ```suggestion block only when you're sure of the exact replacement lines.

**Summary.** Post exactly one summary comment per run with `gh pr comment <PR> --body '...'`, in this shape:

```markdown
<!-- claude-review -->
## Claude review of <short head SHA>

Advisory only: a human approves and merges.

### Standards
<findings, each a line with a link to its inline comment or file, or "No findings.">

### Spec
<the issue reviewed against; findings; then "Files outside Scope:" with the list, or "None.">

### Earlier threads
<how many you resolved, and how many are still open. Leave out on a first review.>

<one line: the number of findings per axis, and the worst one in each axis>
```

Don't rank findings across the two axes: a change can pass one and fail the other.
