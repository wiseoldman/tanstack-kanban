# comments

Comments a User writes on a Card on a Board, in its Card dialog and on its page. The list they show in, with its tabs All, Activity and Comments, is in `features/activity`. A Template's Cards have none, and copies to and from a Template leave them out.

- **A comment** is a row in `card_comment`: Markdown by the rules of descriptions (ADR 0006), up to 10,000 characters, saved without blank lines around it. Deleting the Card (so its Column or Board too) or the User deletes it. It adds nothing to the activity.
- **Posting**: `addComment` refuses a blank comment (also one with only empty formats, like `- `), one that is too long, one with a null character, and one more than the User can have (board/README.md, Limits). Another User's Card gives the same answer as a missing one.
- **The box** (`CommentBox`) is the description's `DescriptionBox` with words of its own, so it has the same formats and `/` menu, and the same plain text box when the editor can't load. The Comment button or Ctrl or Cmd with Enter posts. While it is in use it scrolls above a phone's keyboard when that opens, its button included. The box empties once the comment is saved, and the list then refreshes; if it can't be saved, a toast says so and the text stays.
- **An unposted comment** (`comment-draft.ts`) is kept for each Card in the React Query cache, so it is there again when the Card is next opened in the same tab, and goes when signing out clears the cache. A reload loses it, so on the Card's page the browser asks first (`hasUnpostedComment`), like it does for an unsaved title or description.
- **Posted comments** show through `DescriptionText` (`features/cards`), without an editor. Links open in a new tab.
- **The ⋯ menu** on every posted comment ("Comment actions") has Edit and Delete. Neither adds to the activity.
- **Editing** (`EditComment`, `comment-edits.ts`) shows the comment in the same box it was written in, with Save and Cancel. Ctrl or Cmd with Enter saves, and Escape cancels, unless the `/` menu is open: then it closes only that. `editComment` has the rules of `addComment`. Saving without a change saves nothing, also where the editor would write the Markdown differently. Several comments can be edited at once. If it can't be saved, a toast says so and the box stays.
- **"edited"** shows next to the time once the text was changed: `updated_at` then differs from `created_at`, which stays, as does the comment's place in the list.
- **An unsaved edit** is kept for each Card next to its unposted comment, but only while the Card is open. It stays through a switch of tabs and a refresh, and its box stays in the list even when the comment isn't in what is loaded, like after it was deleted elsewhere. Closing the Card or leaving its page asks first (`hasChangedComment`), and on the page so does the browser when the tab closes. Back from the dialog doesn't ask, and loses it.
- **Deleting** asks first, and is for good. If it fails, a toast says so and the comment stays.
- **Another User's comment** gives the same answer as a missing one, for both.
- **Focus** goes back to the ⋯ button after Save, Cancel or a cancelled delete, and to the list after a delete.
