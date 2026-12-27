import { cn } from "cn";
import { PlusIcon } from "lucide-react";
import { useId, useState } from "react";

import { PAGE_ACTION_CLASSES } from "#/components/ListPage";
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
import { RadioGroup, RadioGroupItem } from "#/components/ui/radio-group";
import { Switch } from "#/components/ui/switch";

import { BOARD_NAME_MAX_LENGTH } from "./board-name";
import { useBoardNameDialog } from "./use-board-name-dialog";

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
 * open with an error if it rejects. `label` names the button (default New).
 */
export function NewBoardDialog({
	onCreate,
	templates = [],
	label = "New",
}: {
	onCreate: (name: string, templateId?: string) => Promise<void>;
	templates?: ReadonlyArray<TemplateChoice>;
	label?: string;
}) {
	const [useTemplate, setUseTemplate] = useState(false);
	const [templateId, setTemplateId] = useState(templates[0]?.id);
	const chosen = useTemplate ? templateId : undefined;
	const { open, changeOpen, name, setName, canSubmit, failure, submit } =
		useBoardNameDialog(
			(name) => (chosen ? onCreate(name, chosen) : onCreate(name)),
			"Couldn't create the board. Try again.",
			() => {
				setUseTemplate(false);
				setTemplateId(templates[0]?.id);
			},
		);
	const nameId = useId();
	const switchId = useId();
	const templateIdPrefix = useId();

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<DialogTrigger asChild>
				<Button className={PAGE_ACTION_CLASSES}>
					<PlusIcon aria-hidden="true" />
					{label}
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
						<RadioGroup
							aria-label="Template"
							value={templateId}
							onValueChange={setTemplateId}
						>
							{templates.map((template) => (
								<label
									key={template.id}
									htmlFor={`${templateIdPrefix}-${template.id}`}
									className={cn(
										"flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-ring",
										template.id === templateId && "border-primary bg-accent",
									)}
								>
									<RadioGroupItem
										id={`${templateIdPrefix}-${template.id}`}
										value={template.id}
									/>
									<span className="grid">
										<span className="font-medium">{template.name}</span>
										<span className="text-muted-foreground text-xs">
											{template.summary}
										</span>
									</span>
								</label>
							))}
						</RadioGroup>
					)}
					{failure && (
						<p role="alert" className="text-destructive text-sm">
							{failure}
						</p>
					)}
					<DialogFooter>
						<Button type="submit" disabled={!canSubmit}>
							Create
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
