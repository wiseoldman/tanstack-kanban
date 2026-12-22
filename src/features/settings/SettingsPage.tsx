import { type FormEvent, useId, useState } from "react";

import { LIST_CLASSES, ListPage, ListSection } from "#/components/ListPage";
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

/** The message an action rejected with, to show on the page. */
function messageOf(cause: unknown): string {
	return cause instanceof Error ? cause.message : String(cause);
}

/** What the page does; each rejects with a message to show when it fails. */
export interface SettingsActions {
	onRename: (name: string) => Promise<void>;
	/** Starts linking: on success the browser leaves for the provider. */
	onLink: (provider: ProviderId) => Promise<void>;
	onUnlink: (provider: ProviderId) => Promise<void>;
	/** Deletes the User and signs out. */
	onDelete: () => Promise<void>;
}

/**
 * `/settings`: the signed-in User's display name, email, linked sign-ins and
 * Delete account. `configured` are the providers this deploy offers.
 * `linkFailed`: a provider's link came back without linking.
 */
export function SettingsPage({
	settings,
	configured,
	linkFailed = false,
	onRename,
	onLink,
	onUnlink,
	onDelete,
}: {
	settings: Settings;
	configured: readonly ProviderId[];
	linkFailed?: boolean;
} & SettingsActions) {
	return (
		<ListPage title="Settings">
			<Profile
				name={settings.name}
				email={settings.email}
				onRename={onRename}
			/>
			<LinkedSignIns
				linked={settings.providers}
				configured={configured}
				initialError={
					linkFailed
						? `That sign-in couldn't be linked. Link one that uses ${settings.email} and isn't linked to another account.`
						: null
				}
				onLink={onLink}
				onUnlink={onUnlink}
			/>
			<DeleteUser email={settings.email} onDelete={onDelete} />
		</ListPage>
	);
}

/**
 * Delete account asks for the User's email, typed exactly (case and
 * surrounding spaces aside), before it calls `onDelete`. It stays open with
 * the reason if that fails.
 */
function DeleteUser({
	email,
	onDelete,
}: {
	email: string;
	onDelete: () => Promise<void>;
}) {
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

	async function confirmDelete(event: FormEvent) {
		event.preventDefault();
		if (!confirmed || deleting) return;
		setDeleting(true);
		setError(null);
		try {
			await onDelete();
		} catch (cause) {
			setError(messageOf(cause));
		} finally {
			setDeleting(false);
		}
	}

	return (
		<ListSection
			title="Delete account"
			description="Deletes your boards, your templates and your sign-ins for good, and signs you out. Signing in again with the same email starts a new, empty account."
		>
			<AlertDialog open={open} onOpenChange={changeOpen}>
				<AlertDialogTrigger asChild>
					<Button variant="destructive">Delete account</Button>
				</AlertDialogTrigger>
				<AlertDialogContent>
					<form onSubmit={confirmDelete} className="grid gap-4">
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
		</ListSection>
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
	const nameId = useId();
	const [draft, setDraft] = useState(name);
	const [previousName, setPreviousName] = useState(name);
	const [saving, setSaving] = useState(false);
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// Renamed elsewhere, such as in another tab: the field follows, unless
	// there is something typed in it that isn't saved yet.
	if (name !== previousName) {
		setPreviousName(name);
		if (draft === previousName) {
			setDraft(name);
			setSaved(false);
		}
	}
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
			setError(messageOf(cause));
		} finally {
			setSaving(false);
		}
	}

	return (
		<ListSection title="Profile">
			{/* A name is short: the field stays a name's width, not the page's. */}
			<form onSubmit={save} className="max-w-md">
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
			</form>
			{/* Not a box: the email can't be changed here, so it reads as text. */}
			<dl className="mt-6 space-y-2">
				<dt className="font-medium text-sm leading-none">Email</dt>
				<dd className="break-words text-sm">{email}</dd>
			</dl>
		</ListSection>
	);
}

function LinkedSignIns({
	linked,
	configured,
	initialError,
	onLink,
	onUnlink,
}: {
	linked: readonly ProviderId[];
	configured: readonly ProviderId[];
	/** What to say about a link that came back failed; shown until the next click. */
	initialError: string | null;
	onLink: (provider: ProviderId) => Promise<void>;
	onUnlink: (provider: ProviderId) => Promise<void>;
}) {
	const [busy, setBusy] = useState<ProviderId | null>(null);
	const [error, setError] = useState<string | null>(initialError);

	async function run(provider: ProviderId, action: typeof onLink) {
		setBusy(provider);
		setError(null);
		try {
			await action(provider);
		} catch (cause) {
			setError(messageOf(cause));
		} finally {
			setBusy(null);
		}
	}

	return (
		<ListSection
			title="Linked sign-ins"
			description="A link by email always signs you in, so you can unlink any of these."
		>
			<ul aria-label="Linked sign-ins" className={LIST_CLASSES}>
				{PROVIDER_IDS.map((id) => {
					const name = PROVIDER_NAMES[id];
					const isLinked = linked.includes(id);
					return (
						<li
							key={id}
							aria-label={name}
							className="flex items-center justify-between gap-4 px-4 py-3"
						>
							<span className="min-w-0">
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
		</ListSection>
	);
}
