---
name: pr
description: "Use when writing a PR body."
metadata:
  credits:
    skill: show-me
    author: Dex Horthy
    organisation: Humanlayer
    url: "https://github.com/humanlayer/skills/blob/main/plugins/show-me/skills/show-me/SKILL.md"
---

Use this template for writing the PR body:

```markdown
## Summary

<diagram, diff-sketch, or tree>

## Evidence

- **Before:** <screenshot/output/failing test run>
  **After:** <screenshot/output/passing test run>

## Merge Danger

**Door:** <one-way or two-way>

<optional: description>

**Blast Radius:** <one-word description>

<optional: potential ramifications of merge>
```

## Sections

Skip all preambles and keep prose brief. Use the user's domain language from `GLOSSARY.md`.

### Summary

Pick the smallest view that makes the key point clear.

- Show logic or an algorithm as pseudocode:

```text
on(save)
  if content is unchanged
    return cached result
  write new content
  return fresh result
```

- Show runtime control flow as a call tree:

```text
submitForm
  createSession
    persistPrompt
    launchAgent
  navigateToSession
```

- Show UI structure as a component tree, including state and module boundaries that matter:

```text
<SessionPage> (apps/example/src/routes/session.tsx)
  useSessionEvents()
  <SessionToolbar>
    <RunSkillButton> (packages/ui)
```

- Show file responsibility or a broad refactor as a shallow file tree:

```text
src/
├── commands/       # parses user actions
├── sessions/       # owns session state
└── transport/      # sends API requests
```

- Show component interaction, control flow, or data flow with Mermaid:

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Daemon
    User->>UI: choose command
    UI->>Daemon: send expanded prompt
    Daemon-->>UI: stream result
```

- Use `diff` when the point is what changes and the surrounding shape already exists. Match the diff shape to the topic.

For a component change:

```diff
 <SessionPage>
   useSessionEvents()
   <SessionToolbar>
+    <RunSkillButton />
   <SessionTimeline>
+    <SkillResultCard />
```

For a file-layout change:

```diff
 src/
 ├── commands/
+│   └── show-me.ts       # expands the slash command
 ├── sessions/
-└── transport.ts
+└── transport/
+    ├── client.ts
+    └── stream.ts
```

For a call-tree or call-stack change:

```diff
 submitForm
   createSession
     persistPrompt
+    expandSkillMention
     launchAgent
-  navigateToSession
+  navigateToSession
+    subscribeToEvents
```

For a state or control-flow change:

```diff
 on(save)
-  write content
+  if content is unchanged
+    return cached result
+  write new content
+  invalidate cache
```

- Show the whole block when most of it is new, when omitted context would hide ownership or order, or when the user needs a copyable target shape:

```ts
function expandSkill(command: string): string {
  const skillName = command.slice(1);
  return `use the ${skillName} skill`;
}
```

#### Guidance

Place each visual next to the short text it supports. Keep only the calls, files, props, states, and boundaries needed to answer the user's current question or the options to resolve the current discussion point.

You may use one of these, you may use several, it is unlikely you will use all of them. Use your judgement and don't overwhelm the user.

### Evidence

Concrete evidence that the change works. Show a before and after.

Screenshots are S-tier - when the environment is set up for it and the change is visual.

#### Screenshots (local change)

For a visual change, take before and after shots at the desktop and phone viewports with `scripts/pr-screenshots.ts` (not `pnpm screenshots`, which refreshes the README images). Each page is `[name=]/path`, then optional `> role:Name` clicks on the first element with that role whose accessible name starts with Name. It signs in as the Seed User, who owns the demo Boards (`--new-user` for an empty account):

```bash
node scripts/pr-screenshots.ts --label after --issue <n> /settings \
  "board-menu=/ > link:Mobile app launch > button:Board actions"
```

It saves `.pr-<n>/<label>-<desktop|phone>-<name>.png`, where `<n>` is the issue number. Without `--url` it seeds a throwaway database, builds and serves the app itself (set `PLAYWRIGHT_CHROMIUM_PATH` for a preinstalled Chromium).

1. **Before:** take them before you change any code. If the change is already made, serve main from a separate worktree (`git worktree add <dir> origin/main`, `pnpm install`, `pnpm db:seed`, `pnpm build`, `pnpm preview --port <free port>` there) and run the script from your branch with `--label before --url http://localhost:<port>`.
2. **After:** run it again with `--label after` once the change is done, with the same pages.
3. **Commit** the `.pr-<n>/` folder on its own (`Add PR screenshots`), push, and note that commit's full SHA.
4. **Remove** it in the next commit (`git rm -r .pr-<n>` and `Remove PR screenshots`), so `main` never gets the images. The squash merge drops both commits; the SHA keeps the images reachable.
5. **Link** each image by that SHA, in a Before | After table per page and viewport. Show phone shots at `width="300"`:

```markdown
| Before | After |
| --- | --- |
| ![before desktop menu](https://raw.githubusercontent.com/<owner>/<repo>/<sha>/.pr-<n>/before-desktop-board-menu.png) | ![after desktop menu](https://raw.githubusercontent.com/<owner>/<repo>/<sha>/.pr-<n>/after-desktop-board-menu.png) |
| <img src="https://raw.githubusercontent.com/<owner>/<repo>/<sha>/.pr-<n>/before-phone-board-menu.png" width="300"> | <img src="https://raw.githubusercontent.com/<owner>/<repo>/<sha>/.pr-<n>/after-phone-board-menu.png" width="300"> |
```

Look at every image before you link it: a shot of the wrong state is worse than none.

Execution-based evidence is A-tier. Test results, console output. Show the exact test that now fails and passes, using pseudocode.

### Merge Danger

Describe whether it's a one-way or two-way door. You can walk back through two-way doors, but not one-way doors. A PR that is cheap to roll back is lower risk. Changes that involve destructive actions or hard-to-reverse decisions are one-way doors.

The blast radius is the potential impact or scope of the changes introduced by this PR. Consider all possibilities. Examples are layout shift, breakages for consumers, mobile responsiveness, etc.
