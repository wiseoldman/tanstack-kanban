# Card descriptions are Markdown, edited with Tiptap

A Card's description is saved as Markdown, in the text column that held plain text before. The User edits it in place, formatted, in a Tiptap 3 editor. We chose Markdown because it stays readable and portable outside the app, because every plain-text description already is Markdown (so there is no migration), and because saved text can never be HTML that a page would run.

- **Nothing the User wrote may be lost.** The editor shows headings 1 to 3, bullet and ordered lists, blockquotes, code blocks, bold, italic, strikethrough, inline code and links. All other Markdown (images, tables, task lists) and anything that looks like HTML stays as the text it is. Tiptap's own Markdown reader drops or rewrites much of that, so `description-markdown.ts` sets how each format is read and written.
- **Single line breaks count**, unlike in standard Markdown, because plain-text descriptions have them.
- **The Markdown can differ from what was typed**: `*` becomes `\*` where it would otherwise start italics, and an empty HTML comment (`<!---->`) keeps apart two things that would read as one. The editor shows neither. Opening a Card never saves such a rewrite; only a change by the User does.
- **Only http, https and mailto links work.** Others stay text.
- **The editor and the formats load apart from the page**, since together they are about 160 KB gzipped. The Board never waits for them, but every Board does download them, in the background once the browser is idle, also when no Card is opened. That is the price for a first Card that opens formatted (#337). If they can't load, the User gets a plain text box with the Markdown, and comments show theirs as it is.
- **Raw Markdown never shows while they load.** A Card's own page comes from the server with the description formatted, and that stays until the editor takes its place. Elsewhere a placeholder shows. React's `lazy` and `Suspense` can't do this: a fallback stays for 300 ms or more, and one that waits on the server's HTML replaces it when any context above it changes. So `load-once.ts` loads them instead.
- **All `@tiptap/*` packages stay on exactly the same version**, and an upgrade must keep the round-trip tests in `description-markdown.test.ts` passing.

## Comments

Comments on a Card follow all of this too: the same formats, the same editor (`DescriptionBox`) and the same Markdown in the database. A posted comment is only read, and 50 or more can be on screen, so it gets no editor: `DescriptionText` reads its Markdown with the same `description-markdown.ts` and makes plain elements of it, never HTML. (It has one `dangerouslySetInnerHTML`, always empty, which makes React leave alone what the server sent.) Tests hold the two to the same result for each format.

## Considered Options

- **Saving HTML**, as kan.bn does: rejected because it needs a migration and sanitizing wherever it is shown, and is unreadable anywhere else.
- **Saving Tiptap's JSON**: rejected because it ties the data to one editor.
- **A plain text box with a preview**: rejected because the User wanted to see the formatting while typing.
- **`tiptap-markdown`**, the community package: rejected because Tiptap now has an official one, `@tiptap/markdown`.
