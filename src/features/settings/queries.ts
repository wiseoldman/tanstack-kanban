import { and, eq } from "drizzle-orm";

import type { Db } from "#/db";
import { PROVIDER_IDS, type ProviderId } from "#/features/auth/providers";
import { account, user } from "#/features/auth/schema";

import { displayNameError } from "./display-name";

// Every query takes the signed-in User's id and touches only that User's rows.

/** What the Settings page shows of the User. */
export interface Settings {
	name: string;
	email: string;
	/** The providers linked to the User, in PROVIDER_IDS order. */
	providers: ProviderId[];
}

/** The User's settings, or undefined if they are gone. */
export async function readSettings(
	db: Db,
	userId: string,
): Promise<Settings | undefined> {
	const [found] = await db
		.select({ name: user.name, email: user.email })
		.from(user)
		.where(eq(user.id, userId));
	if (!found) return undefined;
	const linked = await db
		.select({ providerId: account.providerId })
		.from(account)
		.where(eq(account.userId, userId));
	const ids = new Set(linked.map((row) => row.providerId));
	return { ...found, providers: PROVIDER_IDS.filter((id) => ids.has(id)) };
}

/**
 * Sets the User's display name, trimmed, and returns it. Blank names, and
 * ones over DISPLAY_NAME_MAX_LENGTH, throw.
 */
export async function renameUser(
	db: Db,
	userId: string,
	name: string,
): Promise<string> {
	const error = displayNameError(name);
	if (error) throw new Error(error);
	const trimmed = name.trim();
	await db.update(user).set({ name: trimmed }).where(eq(user.id, userId));
	return trimmed;
}

/**
 * Unlinks the provider from the User; false if it wasn't linked. Always
 * allowed, even for the last one: a magic link still signs the User in.
 * Better Auth's own unlink endpoint refuses the last, so the app uses this.
 */
export async function unlinkProvider(
	db: Db,
	userId: string,
	provider: ProviderId,
): Promise<boolean> {
	const removed = await db
		.delete(account)
		.where(and(eq(account.userId, userId), eq(account.providerId, provider)))
		.returning({ id: account.id });
	return removed.length > 0;
}

/**
 * Deletes the User for good. One statement: every table that holds their
 * data cascades from `user`, so their sessions and linked sign-ins, their
 * Boards and Templates, and those Columns, Cards and Labels go with it.
 */
export async function deleteAccount(db: Db, userId: string): Promise<void> {
	await db.delete(user).where(eq(user.id, userId));
}
