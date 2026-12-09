// `pnpm db:seed`: migrates the database this environment points at, like
// `pnpm db:migrate`, then adds the known fake data (scripts/seed.ts). It is
// idempotent. Locally, `pnpm dev` and `pnpm test:e2e` run it.
//
// With DATABASE_URL set it refuses unless given `--allow-hosted`, which only
// the test reset passes (a manual run of deploy-test.yml). The steps and the
// refusal live in scripts/prepare-db.ts.
import { parseArgs } from "node:util";

import { prepareDb } from "./prepare-db.ts";

const { values } = parseArgs({
	options: { "allow-hosted": { type: "boolean", default: false } },
});

const { target, seeded } = await prepareDb({
	env: process.env,
	seed: true,
	allowHostedSeed: values["allow-hosted"],
});
console.log(`Migrations applied to ${target}`);
console.log(`Seed applied: ${seeded} Boards inserted`);
