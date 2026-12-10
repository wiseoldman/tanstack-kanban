# theme

The User's colour theme: System (the default), Light or Dark, picked from the User menu (`ThemeMenuItems`, rendered by `features/auth/UserMenu.tsx`).

- The choice is per browser, not per account (#156): a `theme` cookie, kept for a year. `read-theme.ts` reads it (from the request on the server, `document.cookie` in the browser), the root route hands it to `ThemeProvider`, and `ThemedHtml` renders `<html>` with its class. So the server's HTML is already in the right colours: no flash on load.
- Light and Dark put `light` or `dark` on `<html>`. System puts neither, and `styles.css`'s `dark` variant then follows `prefers-color-scheme`. CSS alone decides System, so it is right before any script runs and follows a change of the OS setting live.
- The `dark` variant covers both the shadcn tokens in `styles.css` and every `dark:` utility (such as the Labels' dark colours).
- The toaster (`components/ui/sonner.tsx`) reads the same theme through `useTheme`. Sonner follows the OS itself on System.
