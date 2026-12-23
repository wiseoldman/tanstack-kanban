import { PluginKey, type Transaction } from "@tiptap/pm/state";
import {
	type ChainedCommands,
	type Editor,
	Extension,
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
	/** Makes the block that the cursor is in this format, if it isn't yet. */
	apply: (chain: ChainedCommands, editor: Editor) => ChainedCommands;
}

const heading =
	(level: 1 | 2 | 3): Format["apply"] =>
	(chain) =>
		chain.setHeading({ level });

const FORMATS: ReadonlyArray<Format> = [
	{ name: "Heading 1", icon: Heading1Icon, apply: heading(1) },
	{ name: "Heading 2", icon: Heading2Icon, apply: heading(2) },
	{ name: "Heading 3", icon: Heading3Icon, apply: heading(3) },
	{
		name: "Bullet list",
		icon: ListIcon,
		apply: (chain, editor) =>
			editor.isActive("bulletList") ? chain : chain.toggleBulletList(),
	},
	{
		name: "Ordered list",
		icon: ListOrderedIcon,
		apply: (chain, editor) =>
			editor.isActive("orderedList") ? chain : chain.toggleOrderedList(),
	},
	{
		name: "Blockquote",
		icon: TextQuoteIcon,
		apply: (chain, editor) => {
			if (editor.isActive("blockquote")) return chain;
			// A list item can't start with a quote: there the line leaves the list.
			return editor.can().setBlockquote()
				? chain.setBlockquote()
				: chain.clearNodes().setBlockquote();
		},
	},
	{
		name: "Code block",
		icon: CodeXmlIcon,
		apply: (chain) => chain.setCodeBlock(),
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
							$from.parentOffset === 0 ||
							$from.nodeBefore?.type.name === "hardBreak";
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
							!transaction.getMeta("preventUpdate")),
					command: ({ range, props: format }) => {
						const chain = editor.chain().command(({ tr }) => {
							isolateLine(tr, range);
							return true;
						});
						format.apply(chain, editor).run();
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
	const isBreak = (node: { type: { name: string } } | null | undefined) =>
		node?.type.name === "hardBreak";
	const $to = tr.doc.resolve(typed.to);
	let end = typed.to;
	let next = $to.nodeAfter;
	while (next && !isBreak(next)) {
		end += next.nodeSize;
		next = tr.doc.resolve(end).nodeAfter;
	}
	if (next) tr.delete(end, end + next.nodeSize).split(end);
	tr.delete(typed.from, typed.to);
	if (isBreak(tr.doc.resolve(typed.from).nodeBefore)) {
		tr.delete(typed.from - 1, typed.from).split(typed.from - 1);
	}
}
