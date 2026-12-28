import Placeholder from "@tiptap/extension-placeholder";
import { Fragment, type ResolvedPos, Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { EditorContent, useEditor } from "@tiptap/react";
import {
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { type DescriptionEditorProps, isSubmitKey } from "./DescriptionBox";
import { DescriptionMenu, optionId } from "./DescriptionMenu";
import {
	descriptionFormats,
	isLinkAddress,
	parseDescription,
	serializeDescription,
} from "./description-markdown";
import { descriptionMenu, type OpenMenu } from "./description-menu";

/**
 * The description as formatted text that the User edits in place, for
 * `DescriptionBox`, which loads it when a dialog needs it: Tiptap is large.
 * It takes and gives Markdown.
 */
export default function DescriptionEditor({
	label,
	describedBy,
	placeholder,
	value,
	saved,
	autoFocus = false,
	onChange,
	onBlur,
	onSubmit,
	className,
	height,
}: DescriptionEditorProps) {
	// As the editor was given it, and as the editor writes the same text: that
	// can differ, and isn't a change by the User.
	const given = useRef({ value: saved ?? value, written: "" });
	/** The text the parent has, unless it changed it itself. */
	const latest = useRef(value);
	const submit = useRef(onSubmit);
	useLayoutEffect(() => {
		submit.current = onSubmit;
	});

	const [menu, setMenu] = useState<OpenMenu | null>(null);
	const isMenuOpen = menu !== null;
	const menuId = useId();
	const options = menu?.formats.length ? menuId : undefined;
	const format = menu?.formats[menu.selected];
	const selected = format && optionId(menuId, format);

	const extensions = useMemo(
		() => [
			...descriptionFormats,
			Placeholder.configure({ placeholder }),
			descriptionMenu(setMenu),
		],
		[placeholder],
	);
	const [size, setSize] = useState("height");
	const [content] = useState(() => parseDescription(value));
	const editorProps = useMemo(
		() => ({
			attributes: {
				role: "textbox",
				"aria-multiline": "true",
				"aria-placeholder": placeholder,
				"aria-label": label,
				...(describedBy && {
					"aria-describedby": describedBy,
					"aria-invalid": "true",
				}),
				// Focus stays in the text while the arrows move through the menu.
				"aria-haspopup": "listbox",
				...(options && { "aria-controls": options }),
				...(selected && { "aria-activedescendant": selected }),
				// Tells whoever hears Escape first that it is for the menu.
				...(isMenuOpen && { "data-menu-open": "" }),
				class: className,
				...(height && { style: `${size}: ${height}px` }),
			},
			handleDOMEvents: {
				// Before Tiptap's own, which makes it a new line. Not
				// `handleKeyDown`: on Android that never hears of Enter.
				keydown: (_view: EditorView, event: KeyboardEvent) => {
					if (!submit.current || !isSubmitKey(event)) return false;
					event.preventDefault();
					submit.current();
					return true;
				},
			},
			handleClick: openLink,
			handlePaste: pasteFromEditor,
			clipboardTextParser: (text: string, context: ResolvedPos) => {
				const doc = context.doc.type.schema.nodeFromJSON(
					parseDescription(text),
				);
				return sliceOf(doc.content);
			},
		}),
		[
			label,
			describedBy,
			placeholder,
			options,
			selected,
			isMenuOpen,
			className,
			height,
			size,
		],
	);
	const editor = useEditor({
		extensions,
		content,
		autofocus: autoFocus && "end",
		immediatelyRender: true,
		onCreate: ({ editor }) => {
			const { value: unchanged } = given.current;
			given.current.written = serializeDescription(
				unchanged === value
					? editor.getJSON()
					: editor.schema.nodeFromJSON(parseDescription(unchanged)).toJSON(),
			);
		},
		onUpdate: ({ editor }) => {
			setSize("min-height");
			const written = serializeDescription(editor.getJSON());
			const isSame =
				saved === undefined
					? written === given.current.written
					: written.trimEnd() === given.current.written.trimEnd();
			latest.current = isSame ? given.current.value : written;
			onChange(latest.current);
		},
		onBlur,
		editorProps,
	});

	// Text from outside, like fresh data from the server.
	useLayoutEffect(() => {
		if (value === latest.current) return;
		latest.current = value;
		setSize("min-height");
		editor
			.chain()
			.setMeta("addToHistory", false)
			.setContent(parseDescription(value), { emitUpdate: false })
			.run();
		given.current = {
			value,
			written: serializeDescription(editor.getJSON()),
		};
	}, [editor, value]);

	// Wrapped differently, the text no longer fits the height it had, as when a
	// phone is turned.
	useEffect(() => {
		const release = () => setSize("min-height");
		window.addEventListener("resize", release);
		return () => window.removeEventListener("resize", release);
	}, []);

	return (
		<>
			<EditorContent editor={editor} />
			<DescriptionMenu
				id={menuId}
				menu={menu}
				editorElement={editor.view.dom}
			/>
		</>
	);
}

/** Pasted blocks; a paragraph at either end joins the text around it. */
function sliceOf(content: Fragment): Slice {
	const isParagraph = (node: { type: { name: string } } | null) =>
		node?.type.name === "paragraph";
	return new Slice(
		Fragment.from(content),
		isParagraph(content.firstChild) ? 1 : 0,
		isParagraph(content.lastChild) ? 1 : 0,
	);
}

function openLink(_view: EditorView, _pos: number, event: MouseEvent) {
	if (event.button !== 0 || !(event.target instanceof Element)) return false;
	const href = event.target.closest("a")?.getAttribute("href");
	if (!href || !isLinkAddress(href)) return false;
	window.open(href, "_blank", "noopener,noreferrer");
	return true;
}

/**
 * Markdown copied in VS Code also comes as HTML, where it is only coloured
 * text (and Tiptap would make it a code block), so take its text.
 */
function pasteFromEditor(view: EditorView, event: ClipboardEvent) {
	const data = event.clipboardData?.getData("vscode-editor-data") ?? "";
	if (!/"mode":"(?:markdown|plaintext)"/.test(data)) return false;
	return view.pasteText(event.clipboardData?.getData("text/plain") ?? "");
}
