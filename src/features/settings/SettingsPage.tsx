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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs";
import { PROVIDER_IDS, type ProviderId } from "#/features/auth/providers";
import { BOARD_NAME_MAX_LENGTH } from "#/features/board/board-name";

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

/** The tabs of `/settings`. */
export type SettingsTab = "account" | "workspace";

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
 * `/settings`, with `tab` chosen; picking a tab asks `onTabChange` to show it.
 * Account is the signed-in User's display name, email, linked sign-ins and
 * Delete account. `configured` are the providers this deploy offers.
 * `linkFailed`: a provider's link came back without linking. Workspace renames
 * the current Workspace; without `workspace` it says it couldn't load.
 */
export function SettingsPage({
	tab = "account",
	onTabChange = () => {},
	workspace,
	onRenameWorkspace = async () => {},
	settings,
	configured,
	linkFailed = false,
	onRename,
	onLink,
	onUnlink,
	onDelete,
}: {
	tab?: SettingsTab;
	onTabChange?: (tab: SettingsTab) => void;
	workspace?: { id: string; name: string };
	onRenameWorkspace?: (name: string) => Promise<void>;
	settings: Settings;
	configured: readonly ProviderId[];
	linkFailed?: boolean;
} & SettingsActions) {
	return (
		<ListPage title="Settings">
			<Tabs
				value={tab}
				onValueChange={(value) => onTabChange(value as SettingsTab)}
				className="gap-6"
			>
				{/* Thumb-sized on phones, like the Boards tabs. */}
				<TabsList
					aria-label="Settings to show"
					className="group-data-horizontal/tabs:h-11 md:group-data-horizontal/tabs:h-8"
				>
					<TabsTrigger value="account" className="px-4 md:px-3">
						Account
					</TabsTrigger>
					<TabsTrigger value="workspace" className="px-4 md:px-3">
						Workspace
					</TabsTrigger>
				</TabsList>
				{/* The gap ListPage puts between sections. */}
				<TabsContent value="account" className="space-y-10 text-base">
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
				</TabsContent>
				<TabsContent value="workspace" className="text-base">
					<ListSection title="General">
						{workspace === undefined ? (
							<p role="alert" className="text-destructive text-sm">
								Couldn't load the Workspace. Reload the page to try again.
							</p>
						) : (
							<NameForm
								// Another Workspace starts the field afresh.
								key={workspace.id}
								label="Workspace name"
								name={workspace.name}
								maxLength={BOARD_NAME_MAX_LENGTH}
								autoComplete="off"
								onSave={onRenameWorkspace}
							/>
						)}
					</ListSection>
				</TabsContent>
			</Tabs>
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
			description="Deletes your Workspaces with their boards and templates, and your sign-ins, for good, and signs you out. Signing in again with the same email starts a new, empty account."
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
								Your Workspaces, boards, templates and sign-ins are deleted for
								good. This can't be undone.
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
	return (
		<ListSection title="Profile">
			<NameForm
				label="Display name"
				name={name}
				maxLength={DISPLAY_NAME_MAX_LENGTH}
				autoComplete="name"
				isValid={(draft) => displayNameError(draft) === null}
				onSave={onRename}
			/>
			{/* Not a box: the email can't be changed here, so it reads as text. */}
			<dl className="mt-6 space-y-2">
				<dt className="font-medium text-sm leading-none">Email</dt>
				<dd className="break-words text-sm">{email}</dd>
			</dl>
		</ListSection>
	);
}

/**
 * A name with Save, which is on once the trimmed field holds a different name
 * that `isValid` takes. `onSave` gets it trimmed.
 */
function NameForm({
	label,
	name,
	maxLength,
	autoComplete,
	isValid = (draft) => draft !== "",
	onSave,
}: {
	label: string;
	name: string;
	maxLength: number;
	autoComplete: string;
	isValid?: (draft: string) => boolean;
	onSave: (name: string) => Promise<void>;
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
	const canSave = !saving && trimmed !== name && isValid(trimmed);

	async function save(event: FormEvent) {
		event.preventDefault();
		if (!canSave) return;
		setSaving(true);
		setSaved(false);
		setError(null);
		try {
			await onSave(trimmed);
			setDraft(trimmed);
			setSaved(true);
		} catch (cause) {
			setError(messageOf(cause));
		} finally {
			setSaving(false);
		}
	}

	return (
		// A name is short: the field stays a name's width, not the page's.
		<form onSubmit={save} className="max-w-md">
			<div className="space-y-2">
				<Label htmlFor={nameId}>{label}</Label>
				<div className="flex gap-2">
					<Input
						id={nameId}
						value={draft}
						maxLength={maxLength}
						autoComplete={autoComplete}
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
