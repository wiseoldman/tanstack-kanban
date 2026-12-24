import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Node } from "@tiptap/pm/model";
import { liftListItem } from "@tiptap/pm/schema-list";
import {
	EditorState,
	PluginKey,
	TextSelection,
	type Transaction,
} from "@tiptap/pm/state";
import {
	type Command,
	Extension,
	findParentNodeClosestToPos,
	isNodeActive,
	type Range,
} from "@tiptap/react";
import { exitSuggestion, Suggestion } from "@tiptap/suggestion";
import {
	CodeXmlIcon,
	Heading1Icon,
	Heading2Icon,
	Heading3Icon,
	ListIcon,
	ListOrderedIcon,
	type LucideIcon,
	TextQuoteIcon,
} from "lucide-react";

// The menu that "/" at the start of a line opens in the description's editor.
// `DescriptionMenu` shows it.

export interface Format {
	name: string;
	icon: LucideIcon;
	/** Takes the cursor's line out of what can't hold the format. */
	makeRoom: (tr: Transaction) => void;
	/** Then makes that line the format, if it isn't yet. */
	apply: Command;
}

/** The list that the cursor's line is an item of, not one around that. */
const listAround = ({ selection }: Transaction) =>
	findParentNodeClosestToPos(selection.$from, ({ type }) =>
		type.name.endsWith("List"),
	)?.node.type.name;

/**
 * Moves the cursor's item out of its innermost list. Tiptap's `liftListItem`
 * goes wrong after other steps in the same transaction, so this one starts
 * from a state of its own.
 */
function liftItem(tr: Transaction): boolean {
	const { listItem } = tr.doc.type.schema.nodes;
	if (!listItem) return false;
	const { doc, selection } = tr;
	return liftListItem(listItem)(
		EditorState.create({ doc, selection }),
		(lift) => {
			for (const step of lift.steps) tr.step(step);
			tr.setSelection(TextSelection.create(tr.doc, lift.selection.from));
		},
	);
}

/** An item starts with a paragraph: to be anything else, it leaves the list. */
function leaveList(tr: Transaction) {
	const startsItem = () => {
		const { $from } = tr.selection;
		return $from.node(-1)?.type.name === "listItem" && $from.index(-1) === 0;
	};
	while (startsItem() && liftItem(tr));
}

const heading = (level: 1 | 2 | 3) => ({
	makeRoom: leaveList,
	apply: (({ commands }) => commands.setHeading({ level })) satisfies Command,
});

/** Only the line changes, not the other items of a list it is in. */
const list = (name: "bulletList" | "orderedList") => ({
	makeRoom(tr: Transaction) {
		while (listAround(tr) && listAround(tr) !== name && liftItem(tr));
	},
	apply: (({ tr, commands }) =>
		listAround(tr) === name ||
		commands.toggleList(name, "listItem")) satisfies Command,
});

const FORMATS: ReadonlyArray<Format> = [
	{ name: "Heading 1", icon: Heading1Icon, ...heading(1) },
	{ name: "Heading 2", icon: Heading2Icon, ...heading(2) },
	{ name: "Heading 3", icon: Heading3Icon, ...heading(3) },
	{ name: "Bullet list", icon: ListIcon, ...list("bulletList") },
	{ name: "Ordered list", icon: ListOrderedIcon, ...list("orderedList") },
	{
		name: "Blockquote",
		icon: TextQuoteIcon,
		makeRoom: leaveList,
		apply: ({ state, commands }) =>
			isNodeActive(state, "blockquote") || commands.setBlockquote(),
	},
	{
		name: "Code block",
		icon: CodeXmlIcon,
		makeRoom: leaveList,
		apply: ({ commands }) => commands.setCodeBlock(),
	},
];

/** The open menu. */
export interface OpenMenu {
	/** Those that match what was typed after the "/"; none if nothing does. */
	formats: ReadonlyArray<Format>;
	/** The index of the one that Enter picks. */
	selected: number;
	/** Where the "/" is on the screen now. */
	place: () => DOMRect;
	select: (index: number) => void;
	/** Makes the line this format, without the "/" and what follows it. */
	pick: (format: Format) => void;
	/** Leaves the text as it is. */
	close: () => void;
}

/** Shift+Enter's new line. */
const isBreak = (node: Node | null) => node?.type.name === "hardBreak";

const withoutSpaces = (text: string) =>
	text.toLowerCase().replaceAll(/\s/g, "");

const matching = (query: string) =>
	FORMATS.filter(({ name }) =>
		withoutSpaces(name).includes(withoutSpaces(query)),
	);

const key = new PluginKey<{ active: boolean }>("descriptionMenu");

/** Calls `onChange` with the menu as it opens and changes, and null when it closes. */
export const descriptionMenu = (onChange: (menu: OpenMenu | null) => void) =>
	Extension.create({
		name: "descriptionMenu",
		// Before what Enter and the arrows do elsewhere.
		priority: 2000,
		addProseMirrorPlugins() {
			const { editor } = this;
			let menu: OpenMenu | null = null;
			let query = "";
			const show = (now: OpenMenu | null) => {
				menu = now;
				onChange(now);
			};
			const move = (by: number) => {
				if (!menu?.formats.length) return false;
				const { length } = menu.formats;
				menu.select((menu.selected + by + length) % length);
				return true;
			};

			return [
				Suggestion<never, Format>({
					pluginKey: key,
					editor,
					char: "/",
					startOfLine: true,
					// For "/heading 2".
					allowSpaces: true,
					allow: ({ state, range }) => {
						const $from = state.doc.resolve(range.from);
						// Text can start in the middle of a line too: after bold, say.
						const startsLine =
							$from.parentOffset === 0 || isBreak($from.nodeBefore);
						const typed = state.doc.textBetween(range.from + 1, range.to);
						return (
							startsLine &&
							!$from.parent.type.spec.code &&
							!/^\s/.test(typed) &&
							// "/etc/hosts" or "/etc is": not looking for a format.
							(!/[\s/]/.test(typed) || matching(typed).length > 0)
						);
					},
					// It opens as the User types, not where a "/" already was.
					shouldShow: ({ transaction }) =>
						key.getState(editor.state)?.active ||
						(transaction.docChanged &&
							!transaction.getMeta("paste") &&
							!isHistoryTransaction(transaction) &&
							!transaction.getMeta("preventUpdate")),
					command: ({ range, props: format }) => {
						editor
							.chain()
							.command(({ tr }) => {
								isolateLine(tr, range);
								format.makeRoom(tr);
								return true;
							})
							.command(format.apply)
							.run();
					},
					render: () => {
						const update = (props: {
							query: string;
							clientRect?: (() => DOMRect | null) | null;
							command: (format: Format) => void;
						}) => {
							const selected =
								menu && query === props.query ? menu.selected : 0;
							query = props.query;
							show({
								formats: matching(query),
								selected,
								place: () => props.clientRect?.() ?? new DOMRect(),
								select: (index) => menu && show({ ...menu, selected: index }),
								pick: props.command,
								close: () => exitSuggestion(editor.view, key),
							});
						};
						return {
							onStart: update,
							onUpdate: update,
							onExit: () => show(null),
							onKeyDown: ({ event }) => {
								if (
									event.shiftKey ||
									event.ctrlKey ||
									event.altKey ||
									event.metaKey
								) {
									return false;
								}
								if (event.key === "ArrowDown") return move(1);
								if (event.key === "ArrowUp") return move(-1);
								const format = menu?.formats[menu.selected];
								if (event.key !== "Enter" || !format) return false;
								menu?.pick(format);
								return true;
							},
						};
					},
				}),
			];
		},
	});

/**
 * Deletes `typed` and gives the rest of its line a block of its own, if there
 * are other lines (Shift+Enter) in the paragraph: they stay as they are.
 */
function isolateLine(tr: Transaction, typed: Range) {
	const $to = tr.doc.resolve(typed.to);
	let end = typed.to;
	let next = $to.nodeAfter;
	while (next && !isBreak(next)) {
		end += next.nodeSize;
		next = tr.doc.resolve(end).nodeAfter;
	}
	if (next) tr.delete(end, end + next.nodeSize).split(end);
	tr.delete(typed.from, typed.to);
	let start = typed.from;
	if (isBreak(tr.doc.resolve(start).nodeBefore)) {
		tr.delete(start - 1, start).split(start - 1);
		// Past the end of one block and the start of the next, less the break.
		start += 1;
	}
	// On an empty line, the splits took the cursor on to the next one.
	tr.setSelection(TextSelection.create(tr.doc, start));
}
