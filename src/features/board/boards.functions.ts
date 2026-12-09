import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";
import { requireUser } from "#/features/auth/auth.functions";

import { listBoards } from "./queries";

/** Every Board, for the `/` loader. Runs on the server, signed in only. */
export const getBoards = createServerFn({ method: "GET" })
	.middleware([requireUser])
	.handler(async () => listBoards(await getDb()));
