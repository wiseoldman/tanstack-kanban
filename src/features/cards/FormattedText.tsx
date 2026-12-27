import type { Mark, Node } from "@tiptap/pm/model";
import { getSchema } from "@tiptap/react";
import { createElement, type ReactNode, useMemo } from "react";

import type { DescriptionTextProps } from "./DescriptionText";
import { descriptionFormats, parseDescription } from "./description-markdown";

/**
 * What `DescriptionText` loads when it is needed, as this needs Tiptap's
 * formats. It makes React elements, never HTML, so text stays text.
 */
export default function FormattedText({
	markdown,
	className,
}: DescriptionTextProps) {
	const content = useMemo(() => format(markdown), [markdown]);
	return <div className={className}>{content}</div>;
}

const schema = getSchema(descriptionFormats);

/** Deeper than anyone writes, and before the browser runs out of stack. */
const MAX_DEPTH = 100;

function format(markdown: string): ReactNode {
	try {
		return blocks(schema.nodeFromJSON(parseDescription(markdown)), 0);
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return <p>{markdown}</p>;
	}
}

const TAGS: Record<string, string> = {
	paragraph: "p",
	blockquote: "blockquote",
	bulletList: "ul",
	orderedList: "ol",
	listItem: "li",
	bold: "strong",
	italic: "em",
	strike: "s",
	code: "code",
};

function blocks(parent: Node, depth: number): ReactNode[] {
	if (depth > MAX_DEPTH) throw new RangeError("Nested too deep");
	return parent.children.map((node, index) => {
		const { name } = node.type;
		// Text never changes in place, so a block is its place.
		const key = index;
		if (name === "codeBlock") {
			return (
				<pre key={key}>
					<code>{lines(node)}</code>
				</pre>
			);
		}
		return createElement(
			name === "heading" ? `h${node.attrs.level}` : (TAGS[name] ?? "div"),
			{ key, start: name === "orderedList" ? node.attrs.start : undefined },
			node.isTextblock ? lines(node) : blocks(node, depth + 1),
		);
	});
}

/**
 * The text of one block. A last line with nothing on it needs a break to be as
 * high as the others, which the editor adds too.
 */
function lines(block: Node): ReactNode {
	const last = block.lastChild;
	const endsEmpty =
		!last || last.type.name === "hardBreak" || last.text?.endsWith("\n");
	return (
		<>
			{marked(block.children, 0)}
			{endsEmpty && <br />}
		</>
	);
}

/** Texts next to each other share the element of a format they all have. */
function marked(nodes: readonly Node[], depth: number): ReactNode[] {
	const shown: ReactNode[] = [];
	for (let start = 0; start < nodes.length; ) {
		const node = nodes[start] as Node;
		const mark = node.marks[depth];
		let end = start + 1;
		if (mark) {
			while (nodes[end]?.marks[depth]?.eq(mark)) end++;
			shown.push(
				inMark(mark, start, marked(nodes.slice(start, end), depth + 1)),
			);
		} else {
			shown.push(node.isText ? node.text : <br key={start} />);
		}
		start = end;
	}
	return shown;
}

function inMark(mark: Mark, key: number, children: ReactNode): ReactNode {
	const { name } = mark.type;
	if (name === "link") {
		// `parseDescription` makes links of http, https and mailto alone.
		return (
			<a
				key={key}
				href={mark.attrs.href}
				title={mark.attrs.title ?? undefined}
				target="_blank"
				rel="noopener noreferrer nofollow"
			>
				{children}
			</a>
		);
	}
	return createElement(TAGS[name] ?? "span", { key }, children);
}
