import { PlusIcon } from "lucide-react";
import { type FormEvent, useId, useState } from "react";

import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Switch } from "#/components/ui/switch";
import { cn } from "#/lib/utils";

import { BOARD_NAME_MAX_LENGTH } from "./board-name";

/** A Template the New dialog offers to start from. */
export interface TemplateChoice {
	id: string;
	name: string;
	/** What it holds, e.g. "3 columns · no labels". */
	summary: string;
}

/**
 * The New button and its dialog: asks for a name (at most
 * BOARD_NAME_MAX_LENGTH characters) and hands it, trimmed, to `onCreate`.
 * With `templates`, a "Use template" switch, off whenever the dialog opens,
 * shows a picker of them, the first one chosen; while it is on, `onCreate`
 * also gets the chosen Template's id. Closes when `onCreate` resolves; stays
 * open with an error if it rejects.
 */
export function NewBoardDialog({
	onCreate,
	templates = [],
}: {
	onCreate: (name: string, templateId?: string) => Promise<void>;
	templates?: ReadonlyArray<TemplateChoice>;
}) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [useTemplate, setUseTemplate] = useState(false);
	const [templateId, setTemplateId] = useState(templates[0]?.id);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const nameId = useId();
	const switchId = useId();
	const trimmed = name.trim();
	const chosen = useTemplate ? templateId : undefined;

	function changeOpen(next: boolean) {
		setOpen(next);
		if (next) {
			setName("");
			setUseTemplate(false);
			setTemplateId(templates[0]?.id);
			setFailed(false);
		}
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (!trimmed || busy) return;
		setBusy(true);
		setFailed(false);
		try {
			await (chosen ? onCreate(trimmed, chosen) : onCreate(trimmed));
			setOpen(false);
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogTrigger asChild>
				<Button>
					<PlusIcon aria-hidden="true" />
					New
				</Button>
			</DialogTrigger>
			<DialogContent>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>New board</DialogTitle>
						<DialogDescription>
							{useTemplate
								? "A board with a copy of the template's columns, cards and labels."
								: "A blank board, with no columns or labels yet."}
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={nameId}>Name</Label>
						<Input
							id={nameId}
							value={name}
							onChange={(event) => setName(event.target.value)}
							maxLength={BOARD_NAME_MAX_LENGTH}
							autoComplete="off"
						/>
					</div>
					{templates.length > 0 && (
						<div className="flex items-center gap-3">
							<Switch
								id={switchId}
								checked={useTemplate}
								onCheckedChange={setUseTemplate}
							/>
							<Label htmlFor={switchId}>Use template</Label>
						</div>
					)}
					{useTemplate && (
						<fieldset className="grid gap-2">
							<legend className="sr-only">Template</legend>
							{templates.map((template) => (
								<label
									key={template.id}
									className={cn(
										"flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-ring",
										template.id === templateId && "border-primary bg-accent",
									)}
								>
									<input
										type="radio"
										name="template"
										value={template.id}
										checked={template.id === templateId}
										onChange={() => setTemplateId(template.id)}
										className="accent-primary"
									/>
									<span className="grid">
										<span className="font-medium">{template.name}</span>
										<span className="text-muted-foreground text-xs">
											{template.summary}
										</span>
									</span>
								</label>
							))}
						</fieldset>
					)}
					{failed && (
						<p role="alert" className="text-destructive text-sm">
							Couldn't create the board. Try again.
						</p>
					)}
					<DialogFooter>
						<Button type="submit" disabled={!trimmed || busy}>
							Create
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
