# errors

What the browser is told when a server function fails.

- `planned-error.ts`: `PlannedError`, for a message written for the User. Throw it for anything the caller did wrong: its message is sent as it is.
- `null-character.ts`: the check that names, titles and descriptions share, since Postgres can't store a null character.
- `hide-unexpected.ts`: `hideUnexpectedErrors`, the middleware `src/start.ts` puts on every server function. It lets planned errors, redirects and not-founds through. Anything else, such as a database error with its SQL and values, is logged on the server in full, and the browser gets "Something went wrong. Try again."

A few planned messages ("Not found", "Unauthorized", "Unknown provider" and the display name's) are still thrown as a plain `Error`, so `hide-unexpected.ts` lists them by their whole text.
