import { type FormEvent, useState } from "react";

import { failureText } from "./limits";

/**
 * The state of a dialog that asks for a new Board's name: it starts empty
 * each time it opens (when `onOpen` can reset more), and `submit` hands the
 * trimmed name to `create`. The dialog closes when that resolves, and stays
 * open with `failure` to show when it rejects: the limit it would have passed
 * (limits.ts), or else `fallback`. Blank names and a second submit while one is
 * saving do nothing. With `control` the caller holds whether it is open (e.g.
 * to open it from a menu item); it still starts empty.
 */
export function useBoardNameDialog(
	create: (name: string) => Promise<void>,
	fallback: string,
	onOpen?: () => void,
	control?: { open: boolean; onOpenChange: (open: boolean) => void },
) {
	const [ownOpen, setOwnOpen] = useState(false);
	const open = control ? control.open : ownOpen;
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const trimmed = name.trim();

	// Starts empty each time it opens, however it was opened.
	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
			setName("");
			setFailure(null);
			onOpen?.();
		}
	}

	function changeOpen(next: boolean) {
		if (control) control.onOpenChange(next);
		else setOwnOpen(next);
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!trimmed || busy) return;
		setBusy(true);
		setFailure(null);
		try {
			await create(trimmed);
			changeOpen(false);
		} catch (error) {
			setFailure(failureText(error, fallback));
		} finally {
			setBusy(false);
		}
	}

	return {
		open,
		changeOpen,
		name,
		setName,
		/** False while the name is blank or a create is saving. */
		canSubmit: trimmed !== "" && !busy,
		/** Why the last create failed, or null. */
		failure,
		submit,
	};
}
