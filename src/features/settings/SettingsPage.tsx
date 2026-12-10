import { type FormEvent, useId, useState } from "react";

import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "#/components/ui/alert-dialog";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { PROVIDER_IDS, type ProviderId } from "#/features/auth/providers";

import { DISPLAY_NAME_MAX_LENGTH, displayNameError } from "./display-name";
import type { Settings } from "./queries";

const PROVIDER_NAMES: Record<ProviderId, string> = {
	google: "Google",
	github: "GitHub",
};

/** What the page does; each rejects with a message to show when it fails. */
export interface SettingsActions {
	onRename: (name: string) => Promise<void>;
	/** Starts linking: on success the browser leaves for the provider. */
	onLink: (provider: ProviderId) => Promise<void>;
	onUnlink: (provider: ProviderId) => Promise<void>;
	/** Deletes the account and signs out. */
	onDelete: () => Promise<void>;
}

/**
 * `/settings`: the signed-in User's display name, email, linked sign-ins and
 * Delete account. `configured` are the providers this deploy offers.
 * `linkError` is the error a provider's link came back with, if any.
 */
export function SettingsPage({
	settings,
	configured,
	linkError,
	onRename,
	onLink,
	onUnlink,
	onDelete,
}: {
	settings: Settings;
	configured: readonly ProviderId[];
	linkError?: string;
} & SettingsActions) {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8 md:py-16">
			<h1 className="font-bold text-3xl tracking-tight md:text-4xl">
				Settings
			</h1>
			<Profile
				name={settings.name}
				email={settings.email}
				onRename={onRename}
			/>
			<LinkedSignIns
				linked={settings.providers}
				configured={configured}
				// Better Auth's codes (email_doesn't_match and the like) aren't
				// worth telling apart: each means the same thing to fix.
				cameBackWith={
					linkError
						? `That sign-in couldn't be linked. Link one that uses ${settings.email} and isn't linked to another account.`
						: null
				}
				onLink={onLink}
				onUnlink={onUnlink}
			/>
			<DeleteAccount email={settings.email} onDelete={onDelete} />
		</div>
	);
}

/**
 * Delete account asks for the User's email, typed exactly (case and
 * surrounding spaces aside), before it calls `onDelete`. It stays open with
 * the reason if that fails.
 */
function DeleteAccount({
	email,
	onDelete,
}: {
	email: string;
	onDelete: () => Promise<void>;
}) {
	const headingId = useId();
	const confirmId = useId();
	const [open, setOpen] = useState(false);
	const [typed, setTyped] = useState("");
	const [deleting, setDeleting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const confirmed = typed.trim().toLowerCase() === email.toLowerCase();

	function changeOpen(next: boolean) {
		if (deleting) return;
		setOpen(next);
		setTyped("");
		setError(null);
	}

	async function remove(event: FormEvent) {
		event.preventDefault();
		if (!confirmed || deleting) return;
		setDeleting(true);
		setError(null);
		try {
			await onDelete();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setDeleting(false);
		}
	}

	return (
		<section aria-labelledby={headingId} className="mt-10">
			<h2 id={headingId} className="font-semibold text-lg">
				Delete account
			</h2>
			<p className="mt-1 text-muted-foreground text-sm">
				Deletes your boards, your templates and your sign-ins for good, and
				signs you out. Signing in again with the same email starts a new, empty
				account.
			</p>
			<AlertDialog open={open} onOpenChange={changeOpen}>
				<AlertDialogTrigger asChild>
					<Button variant="destructive" className="mt-4">
						Delete account
					</Button>
				</AlertDialogTrigger>
				<AlertDialogContent>
					<form onSubmit={remove} className="grid gap-4">
						<AlertDialogHeader>
							<AlertDialogTitle>Delete your account?</AlertDialogTitle>
							<AlertDialogDescription>
								Your boards, templates and sign-ins are deleted for good. This
								can't be undone.
							</AlertDialogDescription>
						</AlertDialogHeader>
						<div className="space-y-2">
							<Label htmlFor={confirmId}>Type {email} to confirm</Label>
							<Input
								id={confirmId}
								value={typed}
								autoComplete="off"
								onChange={(event) => setTyped(event.target.value)}
							/>
						</div>
						{error && (
							<p role="alert" className="text-destructive text-sm">
								{error}
							</p>
						)}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
							{/* A plain button: AlertDialogAction would close the dialog
							    before the delete has worked. */}
							<Button
								type="submit"
								variant="destructive"
								disabled={!confirmed || deleting}
							>
								Delete account
							</Button>
						</AlertDialogFooter>
					</form>
				</AlertDialogContent>
			</AlertDialog>
		</section>
	);
}

/** The editable display name and the read-only email. */
function Profile({
	name,
	email,
	onRename,
}: {
	name: string;
	email: string;
	onRename: (name: string) => Promise<void>;
}) {
	const headingId = useId();
	const nameId = useId();
	const emailId = useId();
	const [draft, setDraft] = useState(name);
	const [saving, setSaving] = useState(false);
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const trimmed = draft.trim();
	const canSave =
		!saving && trimmed !== name && displayNameError(trimmed) === null;

	async function save(event: FormEvent) {
		event.preventDefault();
		if (!canSave) return;
		setSaving(true);
		setSaved(false);
		setError(null);
		try {
			await onRename(trimmed);
			setDraft(trimmed);
			setSaved(true);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setSaving(false);
		}
	}

	return (
		<section aria-labelledby={headingId} className="mt-10">
			<h2 id={headingId} className="font-semibold text-lg">
				Profile
			</h2>
			<form onSubmit={save} className="mt-4 space-y-4">
				<div className="space-y-2">
					<Label htmlFor={nameId}>Display name</Label>
					<div className="flex gap-2">
						<Input
							id={nameId}
							value={draft}
							maxLength={DISPLAY_NAME_MAX_LENGTH}
							autoComplete="name"
							onChange={(event) => {
								setDraft(event.target.value);
								setSaved(false);
							}}
						/>
						<Button type="submit" disabled={!canSave}>
							Save
						</Button>
					</div>
					{saved && (
						<p role="status" className="text-muted-foreground text-sm">
							Saved.
						</p>
					)}
					{error && (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					)}
				</div>
				<div className="space-y-2">
					<Label htmlFor={emailId}>Email</Label>
					<Input id={emailId} value={email} readOnly />
				</div>
			</form>
		</section>
	);
}

function LinkedSignIns({
	linked,
	configured,
	cameBackWith,
	onLink,
	onUnlink,
}: {
	linked: readonly ProviderId[];
	configured: readonly ProviderId[];
	/** What to say about a link that came back failed; shown until the next click. */
	cameBackWith: string | null;
	onLink: (provider: ProviderId) => Promise<void>;
	onUnlink: (provider: ProviderId) => Promise<void>;
}) {
	const headingId = useId();
	const [busy, setBusy] = useState<ProviderId | null>(null);
	const [error, setError] = useState<string | null>(cameBackWith);

	async function run(provider: ProviderId, action: typeof onLink) {
		setBusy(provider);
		setError(null);
		try {
			await action(provider);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(null);
		}
	}

	return (
		<section aria-labelledby={headingId} className="mt-10">
			<h2 id={headingId} className="font-semibold text-lg">
				Linked sign-ins
			</h2>
			<p className="mt-1 text-muted-foreground text-sm">
				A link by email always signs you in, so you can unlink any of these.
			</p>
			<ul
				aria-label="Linked sign-ins"
				className="mt-4 divide-y rounded-lg border"
			>
				{PROVIDER_IDS.map((id) => {
					const name = PROVIDER_NAMES[id];
					const isLinked = linked.includes(id);
					return (
						<li
							key={id}
							aria-label={name}
							className="flex items-center justify-between gap-4 px-4 py-3"
						>
							<span>
								<span className="block font-medium">{name}</span>
								<span className="block text-muted-foreground text-sm">
									{isLinked ? "Linked" : "Not linked"}
								</span>
							</span>
							{isLinked ? (
								<Button
									variant="outline"
									disabled={busy !== null}
									onClick={() => run(id, onUnlink)}
								>
									Unlink {name}
								</Button>
							) : configured.includes(id) ? (
								<Button
									variant="outline"
									disabled={busy !== null}
									onClick={() => run(id, onLink)}
								>
									Link {name}
								</Button>
							) : null}
						</li>
					);
				})}
			</ul>
			{error && (
				<p role="alert" className="mt-2 text-destructive text-sm">
					{error}
				</p>
			)}
		</section>
	);
}
