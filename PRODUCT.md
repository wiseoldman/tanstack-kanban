# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary:** a single signed-in **User** organising their own work on private **Boards**, on desktop and on a phone. No one else sees their **Boards** or **Templates**.
- **Secondary:** people Philip shows the app to, who explore the seeded demo **Boards** (for example "Kitchen renovation", "Mobile app launch").
- **Owner context:** the app is Philip's learning project for TanStack Start and agentic development, so it is also a showcase of a professional agentic workflow (inferred from the project's stated purpose; confirmed by Philip delegating these answers).

## Product Purpose

A personal kanban app: a **User** signs in with a passwordless email link, creates **Boards** (empty or from a **Template**), and moves **Cards** across ordered **Columns**, marking them with **Labels**. Success means the everyday loop (add a **Card**, drag it to the next **Column**, find it again) feels fast and calm on both phone and desktop.

## Positioning

Personal, not collaborative: no teams, sharing, comments or notifications, so the app can stay simple and quick where team tools like Trello carry workspace overhead. (Inferred; Philip delegated this answer.)

## Operating Context

- Used in short sessions to capture and move work, often on a phone, as well as longer planning sessions on desktop.
- Domain words come from `GLOSSARY.md`: **User**, **Board**, **Archived**, **Column**, **Card**, **Label**, **Template**. Use them in UI copy and avoid the listed synonyms (task, ticket, list, lane, tag, project, workspace).

## Capabilities and Constraints

- Sign-in: passwordless email link (Better Auth), no passwords.
- **Boards**: create, rename, archive and unarchive (archiving is reversible; deleting is not), create from built-in or own **Templates**.
- **Cards**: add, edit in a dialog, drag between and within **Columns** (dnd-kit), carry any number of the **Board**'s **Labels**; **Label** colours come from a fixed set.
- Stack (existing): TanStack Start (React, TanStack Router, Vite), Tailwind CSS, Postgres via Drizzle.
- **UI components: keep using shadcn/ui components** (`components.json`, style `radix-nova`, lucide icons). They may be restyled completely away from the shadcn defaults when the design calls for it (confirmed by Philip, 2026-12-18).
- Light and dark themes with a theme menu already exist; phone and desktop layouts are both tested (Playwright `desktop` and `phone` projects).

## Brand Commitments

- Name: TanStack Kanban. An app mark exists (`public/favicon.svg`, used in the shell). No other binding brand assets or voice rules.

## Evidence on Hand

- Seeded demo **Boards** and **Templates** (`scripts/seed.ts`) are the only real content. No users, testimonials, metrics or press exist; don't invent them.

## Product Principles

1. Personal and private first: every screen is about one **User**'s own work.
2. The core loop (add, move, find a **Card**) must stay fast on a phone as well as on desktop.
3. Reversible over destructive: prefer archive and undo to delete.
4. Use the glossary's words, consistently, everywhere.

## Accessibility & Inclusion

No formal standard set yet. Keep the existing baseline: keyboard-operable controls (shadcn/Radix), visible focus, both themes readable, touch-sized targets on phones. Treat WCAG 2.2 AA as the target unless Philip decides otherwise (inferred).
