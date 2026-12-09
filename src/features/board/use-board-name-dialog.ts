import { type FormEvent, useState } from "react";

/**
 * The state of a dialog that asks for a new Board's name: it starts empty
 * each time it opens (when `onOpen` can reset more), and `submit` hands the
 * trimmed name to `create`. The dialog closes when that resolves, and stays
 * open with `failed` set when it rejects. Blank names and a second submit
 * while one is saving do nothing.
 */
export function useBoardNameDialog(
	create: (name: string) => Promise<void>,
	onOpen?: () => void,
) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const trimmed = name.trim();

	function changeOpen(next: boolean) {
		setOpen(next);
		if (next) {
			setName("");
			setFailed(false);
			onOpen?.();
		}
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!trimmed || busy) return;
		setBusy(true);
		setFailed(false);
		try {
			await create(trimmed);
			setOpen(false);
		} catch {
			setFailed(true);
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
		failed,
		submit,
	};
}
