# TanStack Kanban

A personal kanban app: signed-in users organise work as cards moving across the columns of a board.

## Language

**User**:
A person who signs in. Each **User** owns their own **Workspaces**, and with them the **Boards** and **Templates** in those, and no one else sees them.
_Avoid_: Account, member

**Workspace**:
A named space owned by one **User** that holds **Boards** and **Templates**. Every **User** has at least one, starting with "Personal". Deleting a **Workspace** deletes what it holds.
_Avoid_: Team, organisation, folder, account

**Board**:
A named surface in one of a **User**'s **Workspaces** that holds an ordered set of **Columns** and its own **Labels**.
_Avoid_: Project

**Archived**:
A state of a **Board** its **User** has put away: it leaves the Active list of **Boards** for the Archived one, and stays fully editable. A **Board** that isn't archived is active. Archiving can be undone, unlike deleting.
_Avoid_: Hidden, closed, done

**Column**:
An ordered stage on a **Board** or **Template** (for example "To do", "Doing", "Done") that holds **Cards**.
_Avoid_: List, lane, status

**Card**:
A single piece of work on a **Board** or **Template**, placed in exactly one **Column** at a position. It can carry any number of the **Labels** that belong to the same **Board** or **Template**.
_Avoid_: Task, ticket, item

**Board key**:
A short code of 2 to 5 capital letters and digits that a **Board** gets from its name when it is made, for example `MAL` for "Mobile app launch". No two of a **User**'s **Boards** share one, archived ones included. Renaming the **Board** keeps it; the **User** can change it on purpose, and then every **Card identifier** on the **Board** follows (links with the old key stop working).
_Avoid_: Prefix, project key, slug

**Card identifier**:
A **Card**'s short name on its **Board**: the **Board key**, a dash and the **Card**'s number, for example `MAL-12`. Numbers count up from 1 as **Cards** are added, are never reused, and stay when a **Card** moves. **Cards** on a **Template** have none until they are copied to a **Board**.
_Avoid_: Card id (that is the internal one), ticket number

**Due date**:
The day a **Card** on a **Board** should be finished by. It is optional, and is a calendar day with no time of day. A **Card** is overdue once that day has passed where it is looked at, in every **Column**. **Cards** on a **Template** have none.
_Avoid_: Deadline, end date, reminder

**Activity**:
What happened to a **Card** on a **Board**, newest first: who created it, and each later change to its title, description, **Column**, **Labels** or **Due date**. A line keeps names as they were when it happened. A new place in the same **Column** isn't part of it, and **Cards** on a **Template** have none.
_Avoid_: Log, history, audit trail, events

**Comment**:
What a **User** wrote on a **Card** on a **Board**, formatted like its description. Comments are listed newest first, by themselves or together with the **Activity**, which they aren't part of. **Cards** on a **Template** have none.
_Avoid_: Note, message, reply

**Label**:
A named, coloured tag that belongs to one **Board** or **Template** and marks **Cards** on it. Its colour comes from a fixed set.
_Avoid_: Tag, category

**Template**:
A named blueprint of **Columns**, **Cards** and **Labels** that a new **Board** can be created from. The new **Board** gets a copy of it once, and later changes to the **Template** never reach **Boards** already made from it. Some **Templates** are built in and can't be changed; the others belong to a **User** and are in one of their **Workspaces**; built-in ones are in none. A **Board** made without a **Template** starts empty.
_Avoid_: Preset, layout, board type
