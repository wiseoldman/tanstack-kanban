// The known fake data: local PGlite, e2e and Neon `test` all get it from
// here, through `pnpm db:seed` (scripts/db-seed.ts). Previews inherit it by
// branching from test, and every preview deploy also gives the preview
// tester (#158) the demo Boards, through `pnpm db:seed --preview-tester`
// (#181). Never run against production.
import { randomUUID } from "node:crypto";

import { addDays } from "date-fns";
import { and, eq, inArray } from "drizzle-orm";

import type { Db } from "../src/db.ts";
import { user } from "../src/features/auth/schema.ts";
import { listBoards } from "../src/features/board/queries.ts";
import { board } from "../src/features/board/schema.ts";
import { toDay } from "../src/features/cards/due-date.ts";
import { card } from "../src/features/cards/schema.ts";
import {
	findBuiltinTemplate,
	type TemplateContents,
} from "../src/features/templates/builtin.ts";
import { copyContents } from "../src/features/templates/queries.ts";

/**
 * The User who owns the seed Boards. Sign in as them with a magic link to
 * this address (locally the link is in GET /api/dev/outbox), or as any new
 * address to start with no Boards.
 */
export const SEED_USER = {
	id: "seed-user",
	name: "Seed User",
	email: "seed@example.test",
	emailVerified: true,
};

/**
 * The ids of the empty Boards the seed gave the seed User before the demo
 * Boards. Removed again, so a database seeded before ends up like a new one.
 */
const RETIRED_SEED_BOARD_IDS = [
	"00000000-0000-4000-8000-000000000001",
	"00000000-0000-4000-8000-000000000002",
	"00000000-0000-4000-8000-000000000003",
];

type DemoCard = TemplateContents["columns"][number]["cards"][number] & {
	/** Its due date, in days from the day of seeding: 0 is due that day. */
	dueInDays?: number;
};

/**
 * A demo Board: a built-in Template, plus Cards for some of its Columns (by
 * Column name) and any Board Labels of its own. A Card names its Labels by
 * their `id` in the Template or in `labels`.
 */
interface DemoBoard {
	name: string;
	templateId: string;
	labels?: TemplateContents["labels"];
	cards: Record<string, ReadonlyArray<DemoCard>>;
}

/**
 * The demo Boards, newest last. Each leaves exactly one Column empty, and
 * has Cards with Labels and Cards without, and Cards due before, on and after
 * the day of seeding. The one due that day puts a Card in the calendar's
 * month of seeding even on its first or last day; later months stay empty.
 *
 * "Mobile app launch" is also the README's picture (scripts/screenshots.ts):
 * it has enough Cards to fill most of a 16:9 screen without any being cut off.
 */
const DEMO_BOARDS: ReadonlyArray<DemoBoard> = [
	{
		name: "Kitchen renovation",
		templateId: "basic",
		labels: [
			{ id: "urgent", name: "Urgent", color: "red" },
			{ id: "to-buy", name: "To buy", color: "yellow" },
		],
		cards: {
			"To do": [
				{
					title: "Get a quote from the electrician",
					description: "Three new sockets above the worktop.",
					labelIds: ["urgent"],
					dueInDays: -2,
				},
				{
					title: "Pick tiles for the backsplash",
					labelIds: ["to-buy"],
					dueInDays: 5,
				},
				{ title: "Choose a paint colour for the walls" },
			],
			"In progress": [
				{
					title: "Order the new worktop",
					labelIds: ["to-buy", "urgent"],
					dueInDays: 0,
				},
				{ title: "Take out the old cabinets" },
			],
			Done: [],
		},
	},
	{
		name: "Mobile app launch",
		templateId: "software-development",
		cards: {
			Backlog: [
				{ title: "Offline mode", labelIds: ["feature"] },
				{ title: "Write the App Store description", dueInDays: 6 },
				{ title: "Home screen widget", labelIds: ["feature"] },
				{
					title: "Search results flicker while typing",
					labelIds: ["bug"],
				},
				{ title: "Collect feedback from the beta testers", dueInDays: 12 },
				{ title: "Remove the old onboarding screens", labelIds: ["chore"] },
			],
			"To Do": [
				{
					title: "App crashes when rotating the settings screen",
					description: "Only on Android tablets.",
					labelIds: ["bug"],
					dueInDays: -1,
				},
				{ title: "Update dependencies", labelIds: ["chore"] },
				{
					title: "Add a dark app icon",
					labelIds: ["feature"],
					dueInDays: 4,
				},
				{ title: "Agree on a launch date with marketing", dueInDays: 1 },
				{
					title: "Keyboard covers the comment box",
					description: "Seen on small iPhones, in landscape.",
					labelIds: ["bug"],
				},
			],
			"In Progress": [
				{
					title: "Push notifications for comments",
					labelIds: ["feature"],
					dueInDays: 0,
				},
				{ title: "Take screenshots for the store listing", dueInDays: 3 },
				{
					title: "Photos upload twice on a slow connection",
					labelIds: ["bug"],
					dueInDays: 2,
				},
				{ title: "Cut the app's start-up time", labelIds: ["chore"] },
			],
			"Code Review": [],
			Done: [
				{ title: "Set up CI", labelIds: ["chore"] },
				{
					title: "Sign in with an email link",
					labelIds: ["feature", "bug"],
				},
				{ title: "Pull to refresh", labelIds: ["feature"] },
				{ title: "Pick a name for the app" },
				{
					title: "Links open in the wrong browser",
					labelIds: ["bug"],
				},
				{ title: "Invite the first beta testers" },
			],
		},
	},
];

/**
 * What a demo Board holds: its built-in Template's contents as they are now,
 * with the demo Cards and Labels added. Throws when the Template is gone or
 * no longer has a Column the demo puts Cards in, so a Template change shows
 * up in the seed's tests instead of quietly dropping Cards.
 */
function demoContents(demo: DemoBoard): TemplateContents {
	const template = findBuiltinTemplate(demo.templateId);
	if (!template) throw new Error(`No built-in Template ${demo.templateId}`);
	const { columns, labels } = template.contents;
	for (const name of Object.keys(demo.cards)) {
		if (!columns.some((column) => column.name === name)) {
			throw new Error(`Template ${template.name} has no Column ${name}`);
		}
	}
	return {
		labels: [...labels, ...(demo.labels ?? [])],
		columns: columns.map((column) => ({
			name: column.name,
			cards: [...column.cards, ...(demo.cards[column.name] ?? [])],
		})),
	};
}

/**
 * Puts the demo Cards' due dates, counted from `today`, on the Cards of the
 * new Board `boardId`. Templates have no due dates, so the copy that made the
 * Board can't bring them.
 */
async function giveDueDates(
	db: Db,
	boardId: string,
	demo: DemoBoard,
	today: Date,
) {
	for (const { title, dueInDays } of Object.values(demo.cards).flat()) {
		if (dueInDays === undefined) continue;
		await db
			.update(card)
			.set({ dueOn: toDay(addDays(today, dueInDays)) })
			.where(and(eq(card.boardId, boardId), eq(card.title, title)));
	}
}

/**
 * Gives the User each demo Board they don't have yet, made from its built-in
 * Template like the app's New dialog does, and says how many it gave.
 *
 * A User has a demo Board when they own a Board with its name: Boards get
 * random ids, so the name is what a second run can recognise. Each Board is
 * written in one statement, so a failed run leaves no half-made Board; its
 * due dates follow, so at worst a Board misses some of those.
 */
export async function giveDemoBoards(
	db: Db,
	ownerId: string,
	today = new Date(),
): Promise<number> {
	const owned = new Set((await listBoards(db, ownerId)).map((b) => b.name));
	let given = 0;
	for (const demo of DEMO_BOARDS) {
		if (owned.has(demo.name)) continue;
		const { id } = await copyContents(
			db,
			ownerId,
			{ name: demo.name },
			demoContents(demo),
		);
		await giveDueDates(db, id, demo, today);
		given++;
	}
	return given;
}

/** What `seedPreviewTester` did. */
export interface PreviewTesterSeed {
	/** Whether it made the tester User, rather than finding one. */
	createdUser: boolean;
	/** Demo Boards it gave them: none unless it made them. */
	boards: number;
}

/**
 * Makes sure a User with the preview tester's email exists, and gives the
 * demo Boards to a tester it has just made. A tester who was already there
 * has had them (or signed in before any seed), so they get nothing: a demo
 * Board they deleted, renamed or changed stays as they left it.
 *
 * The email is matched as the tester sign-in matches it (trimmed, lower
 * case), and the User is made as a magic link would make them (verified,
 * named after the part before the @), so the tester's magic-link sign-in
 * finds this User instead of creating a second one.
 */
export async function seedPreviewTester(
	db: Db,
	rawEmail: string,
): Promise<PreviewTesterSeed> {
	const email = rawEmail.trim().toLowerCase();
	if (!email.includes("@"))
		throw new Error("The preview tester's email has no @");
	const [created] = await db
		.insert(user)
		.values({
			id: randomUUID(),
			name: email.slice(0, email.indexOf("@")),
			email,
			emailVerified: true,
		})
		.onConflictDoNothing({ target: user.email })
		.returning({ id: user.id });
	if (!created) return { createdUser: false, boards: 0 };
	return { createdUser: true, boards: await giveDemoBoards(db, created.id) };
}

/**
 * Inserts the seed User if missing, removes their retired seed Boards, and
 * gives them the demo Boards they don't have. Leaves every other row alone,
 * and says how many Boards it inserted.
 */
export async function seed(db: Db): Promise<number> {
	await db
		.insert(user)
		.values(SEED_USER)
		.onConflictDoNothing({ target: user.id });
	await db
		.delete(board)
		.where(
			and(
				eq(board.ownerId, SEED_USER.id),
				inArray(board.id, RETIRED_SEED_BOARD_IDS),
			),
		);
	return giveDemoBoards(db, SEED_USER.id);
}
