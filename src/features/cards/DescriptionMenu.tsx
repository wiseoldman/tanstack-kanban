import { cn } from "cn";
import { Popover } from "radix-ui";
import { useLayoutEffect, useRef } from "react";

import type { Format, OpenMenu } from "./description-menu";

/** The id of a format's option, in the menu with this id. */
export const optionId = (menuId: string, { name }: Format) =>
	`${menuId}-${name.replaceAll(" ", "-")}`;

const NO_MATCH = "No matching format";

/**
 * The menu of formats at the "/" the User typed (`descriptionMenu`), looking
 * like DropdownMenu. Focus stays in `editorElement`, which points at the
 * selected option. It isn't in a portal: the dialogs are modal, so
 * outside them it couldn't be scrolled or reached by a screen reader.
 */
export function DescriptionMenu({
	id,
	menu,
	editorElement,
}: {
	id: string;
	menu: OpenMenu | null;
	editorElement: HTMLElement;
}) {
	return (
		<>
			{/* Always there, as a screen reader only reads what changes in it. */}
			<p role="status" className="sr-only">
				{menu && announcement(menu)}
			</p>
			{menu && (
				<OpenDescriptionMenu
					id={id}
					menu={menu}
					editorElement={editorElement}
				/>
			)}
		</>
	);
}

function announcement({ formats }: OpenMenu) {
	const { length } = formats;
	if (length === 0) return NO_MATCH;
	return `Format menu open, ${length} ${length === 1 ? "format" : "formats"}`;
}

function OpenDescriptionMenu({
	id,
	menu,
	editorElement,
}: {
	id: string;
	menu: OpenMenu;
	editorElement: HTMLElement;
}) {
	// The context element's scrolling moves the menu along.
	const anchor = useRef({
		getBoundingClientRect: menu.place,
		contextElement: editorElement,
	});
	const list = useRef<HTMLDivElement>(null);
	const { selected } = menu;

	useLayoutEffect(() => {
		const box = list.current;
		const option =
			box?.querySelectorAll<HTMLElement>("[role=option]")[selected];
		if (!box || !option) return;
		const top = option.offsetTop;
		const bottom = top + option.offsetHeight;
		if (top < box.scrollTop) box.scrollTop = top;
		else if (bottom > box.scrollTop + box.clientHeight) {
			box.scrollTop = bottom - box.clientHeight;
		}
	}, [selected]);

	/** Whatever happens in the text itself is up to the editor. */
	function stayOpenInText(event: Event) {
		if (event.target instanceof Node && editorElement.contains(event.target)) {
			event.preventDefault();
		}
	}

	return (
		<Popover.Root open onOpenChange={(open) => open || menu.close()}>
			<Popover.Anchor virtualRef={anchor} />
			<Popover.Content
				ref={list}
				// Radix makes it a dialog, but the list in it is all there is.
				role="presentation"
				align="start"
				sideOffset={4}
				collisionPadding={8}
				onOpenAutoFocus={(event) => event.preventDefault()}
				onCloseAutoFocus={(event) => event.preventDefault()}
				onFocusOutside={stayOpenInText}
				onPointerDownOutside={stayOpenInText}
				// Pressing on it would take focus from the text, which saves it.
				onMouseDown={(event) => event.preventDefault()}
				className="relative z-50 max-h-(--radix-popover-content-available-height) min-w-40 origin-(--radix-popover-content-transform-origin) animate-in overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 text-popover-foreground text-sm shadow-md outline-hidden ring-1 ring-foreground/10 duration-100 fade-in-0 zoom-in-95"
			>
				{menu.formats.length > 0 ? (
					<div id={id} role="listbox" aria-label="Formats">
						{menu.formats.map((format, index) => (
							// biome-ignore lint/a11y/useKeyWithClickEvents: the editor has the focus and handles the keys.
							// biome-ignore lint/a11y/useFocusableInteractive: likewise, through aria-activedescendant.
							<div
								key={format.name}
								id={optionId(id, format)}
								role="option"
								aria-selected={index === selected}
								onClick={() => menu.pick(format)}
								// Not "enter": the menu can open under a resting mouse.
								onPointerMove={() => index === selected || menu.select(index)}
								className={cn(
									"flex cursor-default select-none items-center gap-1.5 rounded-md px-1.5 py-1 pointer-coarse:py-2",
									index === selected && "bg-accent text-accent-foreground",
								)}
							>
								<format.icon aria-hidden="true" className="size-4 shrink-0" />
								{format.name}
							</div>
						))}
					</div>
				) : (
					<p className="px-1.5 py-1 text-muted-foreground">{NO_MATCH}</p>
				)}
			</Popover.Content>
		</Popover.Root>
	);
}
