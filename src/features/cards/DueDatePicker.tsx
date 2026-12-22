import { ClockIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "#/components/ui/button";
import { Calendar } from "#/components/ui/calendar";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover";

import { DueDate } from "./DueDate";
import { timeOf, withDay, withTime } from "./due-date";

/**
 * A button with the due date, or Add due date, that opens a calendar with a
 * time box and Clear due date. Picking a day calls `onChange` at once, at
 * 17:00 when there was no due date; a new time does when its box is left, on
 * Enter, or when the picker closes, not on every digit.
 */
export function DueDatePicker({
	dueAt,
	onChange,
}: {
	dueAt: Date | null;
	/** Gets the new due date, or null when it is cleared. */
	onChange: (dueAt: Date | null) => void;
}) {
	const [open, setOpen] = useState(false);
	/** What is in the time box while it is being changed. */
	const [time, setTime] = useState<string | null>(null);
	const timeId = useId();

	function commitTime() {
		setTime(null);
		if (time === null || !dueAt) return;
		const next = withTime(dueAt, time);
		if (next.getTime() !== dueAt.getTime()) onChange(next);
	}

	/** Closing unmounts the time box without a blur: take what's in it first. */
	function close() {
		commitTime();
		setOpen(false);
	}

	return (
		// Modal, so a click outside closes only this and not the dialog it is in.
		<Popover modal open={open} onOpenChange={(o) => (o ? setOpen(o) : close())}>
			<PopoverTrigger asChild>
				<Button type="button" variant="outline" className="justify-self-start">
					{dueAt ? (
						<DueDate dueAt={dueAt} className="text-foreground text-sm" />
					) : (
						<>
							<ClockIcon aria-hidden="true" />
							Add due date
						</>
					)}
				</Button>
			</PopoverTrigger>
			<PopoverContent
				aria-label="Due date"
				align="start"
				// Start on the picked day, or today, not on Previous month. Radix takes
				// focus back from the Calendar's own autoFocus.
				onOpenAutoFocus={(event) => {
					const day = (event.target as HTMLElement).querySelector<HTMLElement>(
						'button[data-day][tabindex="0"]',
					);
					if (!day) return;
					event.preventDefault();
					day.focus();
				}}
				className="max-h-(--radix-popover-content-available-height) w-auto overflow-y-auto"
			>
				<Calendar
					mode="single"
					required
					selected={dueAt ?? undefined}
					defaultMonth={dueAt ?? undefined}
					onSelect={(day: Date) => onChange(withDay(dueAt, day))}
					// Days big enough for a finger on a phone.
					className="p-0 max-md:[--cell-size:--spacing(10)]"
				/>
				<div className="flex items-center gap-2 border-t pt-2.5">
					<Label htmlFor={timeId}>Time</Label>
					<Input
						id={timeId}
						type="time"
						// Nothing to set a time on until a day is picked.
						disabled={!dueAt}
						value={time ?? (dueAt ? timeOf(dueAt) : "")}
						onChange={(event) => setTime(event.target.value)}
						onBlur={commitTime}
						onKeyDown={(event) => {
							if (event.key === "Enter") close();
						}}
						className="w-auto"
					/>
				</div>
				{dueAt && (
					<Button
						type="button"
						variant="ghost"
						onClick={() => {
							setTime(null);
							setOpen(false);
							onChange(null);
						}}
					>
						Clear due date
					</Button>
				)}
			</PopoverContent>
		</Popover>
	);
}
