# TanStack Kanban

A personal kanban app: signed-in users organise work as cards moving across the columns of a board.

## Language

**Board**:
A named workspace that holds an ordered set of **Columns**.
_Avoid_: Project, workspace

**Column**:
An ordered stage on a **Board** (for example "To do", "Doing", "Done") that holds **Cards**.
_Avoid_: List, lane, status

**Card**:
A single piece of work on a **Board**, placed in exactly one **Column** at a position.
_Avoid_: Task, ticket, item
