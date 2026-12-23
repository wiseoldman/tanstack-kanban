# calendar

The calendar view of a Board: each Card with a Due date, on its day, a month at a time. `BoardPage` (`features/board`) shows it instead of the Columns at `?view=calendar`, hands it the Cards the Label filter leaves, and opens a clicked Card in the usual Card dialog over it. Templates have no due dates and so no calendar.

- `BoardCalendar` is a month grid from tablet width up, with weeks starting on Monday, and on a phone a list of the days that have Cards. Both are rendered and CSS hides one, so the server needn't know the width. Cards on a day keep the Board's order (Column by Column). It only shows and opens Cards: none is added or dragged here.
- The month is `?month=2026-12`; without it, the current month. Months are "YYYY-MM" strings (`month.ts`), like due dates "YYYY-MM-DD", so no time zone can move a Card to another day.
- Today, the current month and what is overdue come from the browser (`useToday`), never the server. Without `?month=` the server leaves the month blank, and the browser fills it in as it hydrates.
- The grid fills the height left on the screen. `useLinesThatFit` measures how many Cards fit in a day; with more, the last line says "+3 more" and opens a list of them all. On a screen too short for two lines a day, the weeks scroll.
