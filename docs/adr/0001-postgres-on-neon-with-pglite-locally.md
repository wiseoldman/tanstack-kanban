# Postgres on Neon, PGlite locally, Drizzle as ORM

The app stores its data in Postgres everywhere. Hosted environments (per-PR previews, test, production) use Neon, because its database branching gives every PR preview its own copy cheaply. Local development and tests use PGlite (Postgres compiled to WASM), one database per worktree, so parallel agents never share or clobber a database and nobody needs Docker. Drizzle is the ORM because it speaks to both Neon and PGlite with the same schema and migrations.

## Considered Options

- **Prisma Postgres**: the owner knew Prisma better, but Neon's branch-per-preview workflow fits the agentic, many-parallel-branches setup better.
- **SQLite first**: simpler to start, but would mean a database migration before going live.
