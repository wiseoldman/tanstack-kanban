# shell

The layout every page lives in: the sidebar navigation, the slot above it for the current Workspace, the slot for the signed-in User's menu, and the app's one Sonner toaster.

- Desktop: the page sits in a rounded, bordered frame (the shadcn sidebar's `inset` variant). The sidebar collapses to an icon rail with the button beside the wordmark; clicking its edge does nothing. Collapsed, the header holds only the expand button (no wordmark, no icon), and nav links name themselves in a tooltip.
- The sidebar writes its state to the `sidebar_state` cookie on every toggle. `sidebar-state.ts` reads it (from the request on the server, `document.cookie` in the browser), and the root route hands it to `AppShell`, so the server renders the sidebar as it was left.
- Phones: the sidebar is a Sheet opened from "Open menu", with no collapse button and no frame.
