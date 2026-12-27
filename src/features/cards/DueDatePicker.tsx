import { cn } from "cn";
import { ClockIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "#/components/ui/button";
import { Calendar } from "#/components/ui/calendar";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "#/components/ui/popover";

import { DueDate } from "./DueDate";
import { fromDay, toDay } from "./due-date";

/**
 * A button with the due date, or Add due date, that opens a calendar. Picking
 * a day calls `onChange` and closes it. With a due date, Clear due date sits
 * under the calendar, which scrolls above it on a short screen.
 */
export function DueDatePicker({
	dueOn,
	onChange,
	size,
}: {
	/** "YYYY-MM-DD". */
	dueOn: string | null;
	/** Gets the new due date, or null when it is cleared. */
	onChange: (dueOn: string | null) => void;
	/** The button's; "sm" to match the label picker's. */
	size?: "sm";
}) {
	const [open, setOpen] = useState(false);
	const selected = dueOn ? fromDay(dueOn) : undefined;

	function pick(next: string | null) {
		setOpen(false);
		onChange(next);
	}

	return (
		// Modal, so a click outside closes only this and not the dialog it is in.
		<Popover modal open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="outline"
					size={size}
					className="justify-self-start"
				>
					{dueOn ? (
						<DueDate
							dueOn={dueOn}
							className={cn(
								"text-foreground",
								size === "sm" ? "text-[0.8rem]" : "text-sm",
							)}
						/>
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
				className="max-h-(--radix-popover-content-available-height) w-auto"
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
			>
				<div className="min-h-0 overflow-y-auto">
					<Calendar
						mode="single"
						required
						selected={selected}
						defaultMonth={selected}
						onSelect={(day: Date) => pick(toDay(day))}
						// Days big enough for a finger on a phone.
						className="p-0 max-md:[--cell-size:--spacing(9)]"
					/>
				</div>
				{dueOn && (
					<Button
						type="button"
						variant="outline"
						className="shrink-0"
						onClick={() => pick(null)}
					>
						Clear due date
					</Button>
				)}
			</PopoverContent>
		</Popover>
	);
}
