import { Plugin, TextSelection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";

// What keys do in the description's editor, where Tiptap's own way falls short.

/**
 * In a list item. Tab isn't among them: it leaves the editor, as in any text
 * box, instead of indenting the item.
 */
export function listItemKeys(editor: Editor) {
	const inList = () => editor.isActive("listItem");
	return {
		Enter: () => editor.commands.splitListItem("listItem"),
		"Mod-]": () =>
			inList() && (editor.commands.sinkListItem("listItem") || true),
		"Mod-[": () =>
			inList() && (editor.commands.liftListItem("listItem") || true),
	};
}

/**
 * Enter three times leaves a code block, as Tiptap's own shortcut does. But a
 * touch keyboard sends new text instead of the key, and has no arrow keys to
 * get out with, so this goes by the text.
 */
export const leaveCodeBlock = new Plugin({
	appendTransaction: (transactions, before, { selection, tr }) => {
		const { $from, empty } = selection;
		const code = $from.parent;
		const { paragraph } = code.type.schema.nodes;
		const old = before.selection.$from.parent;
		const typedOne =
			transactions.some(({ docChanged }) => docChanged) &&
			old.type === code.type &&
			old.content.size === code.content.size - 1;
		if (
			!typedOne ||
			!empty ||
			!paragraph ||
			code.type.name !== "codeBlock" ||
			$from.parentOffset < code.content.size ||
			!code.textContent.endsWith("\n\n\n")
		) {
			return null;
		}
		tr.delete($from.pos - 3, $from.pos);
		const after = tr.selection.$from.after();
		tr.insert(after, paragraph.create());
		return tr.setSelection(TextSelection.create(tr.doc, after + 1));
	},
});
