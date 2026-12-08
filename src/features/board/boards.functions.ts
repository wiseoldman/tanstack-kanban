import { createServerFn } from "@tanstack/react-start";

import { getDb } from "#/db";

import { listBoards } from "./queries";

/** Every Board, for the `/` loader. Runs on the server. */
export const getBoards = createServerFn({ method: "GET" }).handler(async () =>
	listBoards(await getDb()),
);
