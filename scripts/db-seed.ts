// `pnpm db:seed`: migrates the database this environment points at, like
// `pnpm db:migrate`, then adds the known fake data (scripts/seed.ts). It is
// idempotent. Locally, `pnpm dev` and `pnpm test:e2e` run it.
//
// With DATABASE_URL set it refuses unless given an opt-in. `--allow-hosted`,
// which only the test reset passes (a manual run of deploy-test.yml), seeds
// the known fake data. `--preview-tester`, which only preview.yml passes,
// seeds nothing but the demo Boards of the preview tester whose email is in
// PREVIEW_TESTER_EMAIL; without that variable it only migrates, and says it
// skipped seeding. The steps and the refusal live in scripts/prepare-db.ts.
import { parseArgs } from "node:util";

import { prepareDb } from "./prepare-db.ts";

const { values } = parseArgs({
	options: {
		"allow-hosted": { type: "boolean", default: false },
		"preview-tester": { type: "boolean", default: false },
	},
});

if (values["preview-tester"]) {
	const email = process.env.PREVIEW_TESTER_EMAIL?.trim();
	const { target, previewTester } = await prepareDb({
		previewTester: email || undefined,
	});
	console.log(`Migrations applied to ${target}`);
	if (!previewTester) {
		console.log("PREVIEW_TESTER_EMAIL is not set: skipped seeding");
	} else {
		const user = previewTester.createdUser ? "created" : "already there";
		console.log(
			`Preview tester seeded: User ${user}, ${previewTester.boards} demo Boards given`,
		);
	}
} else {
	const { target, seeded } = await prepareDb({
		seed: true,
		allowHostedSeed: values["allow-hosted"],
	});
	console.log(`Migrations applied to ${target}`);
	console.log(`Seed applied: ${seeded} Boards inserted`);
}
