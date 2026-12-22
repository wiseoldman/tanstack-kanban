# React Query owns the User's server data

React Query (TanStack Query) fetches, caches and saves the User's server data: Settings first, then Boards and Templates. The router keeps session and display state: the signed-in User, the Theme and the sidebar. Loaders still start the fetching, by filling the query cache, so pages stay server-rendered. We chose this because Boards shared by a team of Users are planned (not designed yet, so `PRODUCT.md` still describes a personal app), and that needs data that is shared between pages, refreshes in the background and can be updated one Board at a time.

- **One query client per router**, so one per server request. A shared one would hand one User's data to another.
- **Boards are cached by their own id, not their owner's**, so a Board can later belong to a team without changing how it is cached. Because the keys don't name the User, signing out and Delete account clear the whole cache. So does finding another User signed in, which happens when they signed in from another tab.
- **Fresh for 30 seconds**, then refreshed when the page is opened or the User returns to the tab. There is no polling: live updates belong with teams.
- **Offline, reads and changes fail at once** (`networkMode: "always"`). React Query would otherwise hold a change and send it when the connection returns, by which time the User has moved on. Reads aren't retried either (`retry: false`), so nothing waits on a failing one: the cached data stays, and the next visit tries again.

## Considered Options

- **Stay on loaders with `router.invalidate()`**: rejected because every change re-runs every loader on the page, nothing refreshes when the User comes back to a tab, and instant changes need hand-written state beside the loader's data (`useOptimisticMoves`, `usePickedLabels`).
