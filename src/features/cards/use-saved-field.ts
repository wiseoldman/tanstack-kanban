import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * A draft of a saved text that follows it when it changes on the server,
 * unless the User has changed the draft: then the draft stays, and wins when
 * it is saved. `commit` saves the draft as `clean` makes it, unless that is
 * what was last saved or loaded; `clean` returns null for a draft that can't
 * be saved, and the saved text comes back.
 */
export function useSavedField({
	saved,
	clean,
	save,
	failure,
}: {
	saved: string;
	clean: (draft: string) => string | null;
	save: (value: string) => Promise<void>;
	/** The toast when a save fails. */
	failure: string;
}) {
	const [draft, setDraft] = useState(saved);
	/** The last text loaded, or handed to a save since. */
	const last = useRef(saved);
	/** The last text loaded. */
	const loaded = useRef(saved);
	const saving = useRef(0);
	useEffect(() => {
		loaded.current = saved;
		// While a save is under way this can be the text from before it.
		if (saving.current > 0) return;
		const before = last.current;
		last.current = saved;
		setDraft((current) => (current === before ? saved : current));
	}, [saved]);

	async function commit() {
		const value = clean(draft);
		if (value === null) {
			setDraft(last.current);
			return;
		}
		// As it will come back from the server, so it doesn't count as changed.
		setDraft(value);
		if (value === last.current) return;
		last.current = value;
		saving.current++;
		try {
			await save(value);
		} catch {
			last.current = loaded.current;
			toast.error(failure);
		} finally {
			saving.current--;
		}
	}

	/** Whether the draft holds a change that isn't saved, or is still saving. */
	function isUnsaved() {
		const value = clean(draft);
		return saving.current > 0 || (value !== null && value !== last.current);
	}

	return { draft, setDraft, commit, isUnsaved };
}

/**
 * The Card's due date where it is edited: a picked one shows at once, and the
 * saved one comes back with a toast if the save fails. Changes save one after
 * another, so quick ones can't reach the server out of order.
 */
export function useSavedDueDate(
	saved: string | null,
	update: (dueOn: string | null) => Promise<void>,
) {
	const [unsaved, setUnsaved] = useState<{ dueOn: string | null } | null>(null);
	const lastSave = useRef(Promise.resolve());
	const saving = useRef(0);
	const shown = unsaved ? unsaved.dueOn : saved;

	// A saved change stays on show until the refreshed Card arrives, which can
	// be a moment after `update` resolves: the old date would flash otherwise.
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the saved date changes, whatever it is.
	useEffect(() => {
		if (saving.current === 0) setUnsaved(null);
	}, [saved]);

	function save(dueOn: string | null) {
		if (dueOn === shown) return;
		const change = { dueOn };
		setUnsaved(change);
		saving.current++;
		lastSave.current = lastSave.current
			.then(() => update(dueOn))
			.catch(() => {
				toast.error("Couldn't save the due date. Try again.");
				// Unless a later change is on show by now.
				setUnsaved((current) => (current === change ? null : current));
			})
			.finally(() => {
				saving.current--;
			});
	}

	return { shown, save };
}
