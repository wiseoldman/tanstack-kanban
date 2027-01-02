// For tests of a migration: the database as the release before it left it.
import {
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { MIGRATIONS_FOLDER } from "#/db";

/**
 * A copy of the migrations folder that stops before `tag`. The caller removes
 * it with `removeMigrationsCopy`.
 */
export function migrationsBefore(tag: string): string {
	const folder = mkdtempSync(join(tmpdir(), "kanban-migrations-"));
	cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
	const journalPath = join(folder, "meta", "_journal.json");
	const journal = JSON.parse(readFileSync(journalPath, "utf8"));
	const cut = journal.entries.findIndex((e: { tag: string }) => e.tag === tag);
	if (cut < 0) throw new Error(`No migration ${tag} in the journal`);
	journal.entries = journal.entries.slice(0, cut);
	writeFileSync(journalPath, JSON.stringify(journal));
	return folder;
}

export function removeMigrationsCopy(folder: string): void {
	rmSync(folder, { recursive: true, force: true });
}
