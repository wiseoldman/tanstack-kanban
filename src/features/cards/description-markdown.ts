import { MarkdownManager } from "@tiptap/markdown";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import {
	type AnyExtension,
	Extension,
	type JSONContent,
	type MarkdownToken,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

// Reads a Card's description (Markdown) into the editor's document and writes
// it back, without losing anything the User wrote (ADR 0006). Markdown the
// editor has no format for (HTML, tables, images, deeper headings, …) stays
// as the text that was typed, both in the editor and when saved.
//
// @tiptap/markdown alone drops or rewrites much of that. So its parser is told
// to know only the formats below, and text is escaped here, only where it
// would otherwise be read as a format.

/** The only links that are links; anything else stays text. */
export const isLinkAddress = (href: string) =>
	/^(?:https?:\/\/|mailto:)\S/i.test(href);

/** Links by itself, without "[text](…)" around it. */
const isWebAddress = (text: string) => /^https?:\/\/\S/i.test(text);

/** Read as text, whatever is in it, and so written without escapes. */
const VERBATIM =
	/!\[[^[\]\\\n]*\]\([^()\n]*\)|<\/?[a-z][\w-]*(?:\s[^<>\n]*)?\/?>|<!--[^\n]*?-->/i;
const VERBATIM_HERE = new RegExp(`^(?:${VERBATIM.source})`, "i");

/** What starts a block when it is at the start of a line. */
const BLOCK_START =
	/^(?:[-+*](?=[ \t]|$)|-(?:[ \t]*-)+[ \t]*$|>|#{1,3}(?=[ \t]|$)|\d{1,9}[.)](?=[ \t]|$))/;

/** A line that ends the paragraph above it, without a blank line. */
const ENDS_PARAGRAPH =
	/^ {0,3}(?:#{1,3}[ \t]+\S|>|`{3,}[^`\n]*$|~{3,}|(?:[-+*]|1[.)])[ \t]+\S)/;

/**
 * An empty comment, written between two formats, or a format and a word, that
 * Markdown can't tell apart when they touch, like a bold "Note:" right before
 * a letter, or a list and an indented line. It shows nothing, here or in any other Markdown reader.
 */
const SEPARATOR = "<!---->";

// ---- The formats

const literal = (raw: string, text = raw) => ({ type: "escape", raw, text });

type Render = NonNullable<AnyExtension["config"]["renderMarkdown"]>;
type RenderHelpers = Parameters<Render>[1];

const isEmptyParagraph = (node: JSONContent | undefined) =>
	node?.type === "paragraph" && !node.content?.length;

/** Blocks with a blank line between them; an empty paragraph is one more. */
function joinBlocks(blocks: JSONContent[], helpers: RenderHelpers): string {
	let markdown = "";
	let started = false;
	blocks.forEach((block, index) => {
		if (isEmptyParagraph(block)) {
			markdown += "\n";
			return;
		}
		if (started) markdown += "\n\n";
		started = true;
		const text = helpers.renderChild?.(block, index) ?? "";
		// An indented line after a list would be read as part of its last item.
		const afterList = blocks[index - 1]?.type?.endsWith("List");
		markdown += afterList && text.startsWith(" ") ? SEPARATOR + text : text;
	});
	return markdown;
}

const prefixLines = (markdown: string, first: string, rest: string) =>
	markdown
		.split("\n")
		.map((line, index) => `${index === 0 ? first : rest}${line}`.trimEnd())
		.join("\n");

/** A list item's blocks: its first is always a paragraph. */
function parseItem(
	token: MarkdownToken,
	helpers: Parameters<NonNullable<AnyExtension["config"]["parseMarkdown"]>>[1],
): JSONContent[] {
	const blocks: JSONContent[] = [];
	let before: MarkdownToken[] = [];
	const paragraph = (tokens: MarkdownToken[] = []) => {
		blocks.push({
			type: "paragraph",
			content: helpers.parseInline([...before, ...tokens]),
		});
		before = [];
	};
	for (const [index, child] of (token.tokens ?? []).entries()) {
		// A task's box: text, as there are no task lists. In a loose list it is
		// inside the paragraph.
		if (child.type === "checkbox") {
			before = [literal(child.raw ?? "")];
			continue;
		}
		if (["text", "paragraph", "line"].includes(child.type ?? "")) {
			paragraph(
				(child.tokens ?? []).map((inline) =>
					inline.type === "checkbox" ? literal(inline.raw ?? "") : inline,
				),
			);
			continue;
		}
		if (child.type === "heading" && blocks.length === 0) {
			before.push(literal(`${"#".repeat(child.depth ?? 1)} `));
			paragraph(child.tokens);
			continue;
		}
		if (before.length > 0 || (index === 0 && child.type !== "space")) {
			paragraph();
		}
		blocks.push(...helpers.parseChildren([child]));
	}
	if (blocks.length === 0) paragraph();
	return blocks;
}

const leaveCodeBlock = new Plugin({
	appendTransaction: (transactions, before, { selection, tr }) => {
		const { $from, empty } = selection;
		const code = $from.parent;
		const typed =
			transactions.some(({ docChanged }) => docChanged) &&
			before.selection.$from.parent.type === code.type &&
			before.selection.$from.parent.content.size === code.content.size - 1;
		if (
			!typed ||
			!empty ||
			code.type.name !== "codeBlock" ||
			$from.parentOffset < code.content.size ||
			!code.textContent.endsWith("\n\n\n")
		) {
			return null;
		}
		const { paragraph } = code.type.schema.nodes;
		if (!paragraph) return null;
		tr.delete($from.pos - 3, $from.pos);
		const after = tr.selection.$from.after();
		tr.insert(after, paragraph.create());
		return tr.setSelection(TextSelection.create(tr.doc, after + 1));
	},
});

/** Changes to Tiptap's formats, most where its own way would lose text. */
const CHANGES: Record<string, Partial<AnyExtension["config"]>> = {
	doc: {
		renderMarkdown: (node, helpers) => joinBlocks(node.content ?? [], helpers),
	},
	heading: {
		renderMarkdown: (node, helpers) => {
			const text = helpers.renderChildren(node.content ?? []).trim();
			return text && `${"#".repeat(node.attrs?.level ?? 1)} ${text}`;
		},
	},
	hardBreak: { renderMarkdown: () => "\n" },
	// No HTML where bold or italic overlap: it would be read as text.
	bold: { markdownOptions: {} },
	italic: {
		markdownOptions: {},
		renderMarkdown: (node, helpers) => {
			const mark = node.attrs?.underscore ? "_" : "*";
			return `${mark}${helpers.renderChildren(node.content ?? [])}${mark}`;
		},
	},
	strike: { markdownOptions: {} },
	// Code can be bold or a link too; it is the innermost of them.
	code: { excludes: "", priority: 50 },
	blockquote: {
		parseMarkdown: (token, helpers) => {
			const blocks = helpers.parseBlockChildren?.(token.tokens ?? []) ?? [];
			return {
				type: "blockquote",
				content: blocks.length > 0 ? blocks : [{ type: "paragraph" }],
			};
		},
		renderMarkdown: (node, helpers) =>
			prefixLines(joinBlocks(node.content ?? [], helpers), "> ", "> "),
	},
	orderedList: {
		// marked's own ordered lists; Tiptap's also takes "a. " and "iv. ".
		markdownTokenizer: null as never,
		parseMarkdown: (token, helpers) =>
			token.type === "list" && token.ordered
				? {
						type: "orderedList",
						attrs: { start: token.start ?? 1 },
						content: helpers.parseChildren(token.items ?? []),
					}
				: [],
	},
	listItem: {
		// Tab leaves the editor, as in any text box, so it doesn't nest items.
		addKeyboardShortcuts() {
			const inList = () => this.editor.isActive(this.name);
			// Read each time: it holds the text as it is when read.
			const commands = () => this.editor.commands;
			return {
				Enter: () => commands().splitListItem(this.name),
				"Mod-]": () => inList() && (commands().sinkListItem(this.name) || true),
				"Mod-[": () => inList() && (commands().liftListItem(this.name) || true),
			};
		},
		parseMarkdown: (token, helpers) => ({
			type: "listItem",
			content: parseItem(token, helpers),
		}),
		renderMarkdown: (node, helpers, context) => {
			const start = Number(context.meta?.parentAttrs?.start ?? 1);
			const marker =
				context.parentType === "orderedList"
					? `${start + context.index}. `
					: "- ";
			let markdown = "";
			node.content?.forEach((block, index) => {
				if (index > 0) {
					if (isEmptyParagraph(block)) return;
					// A list goes straight under the item's text.
					markdown += block.type?.endsWith("List") ? "\n" : "\n\n";
				}
				markdown += helpers.renderChild?.(block, index) ?? "";
			});
			// Spaces after the marker would move the item's other lines out of it.
			return prefixLines(
				markdown.replace(/^ +/, ""),
				marker,
				" ".repeat(marker.length),
			);
		},
	},
	codeBlock: {
		// Enter three times leaves it, as Tiptap's shortcut does. A touch keyboard
		// sends new text instead of the key, and has no arrow keys to get out with.
		addProseMirrorPlugins() {
			return [...(this.parent?.() ?? []), leaveCodeBlock];
		},
		renderMarkdown: (node) => {
			const code = node.content?.map((child) => child.text).join("") ?? "";
			const longest = Math.max(
				2,
				...[...code.matchAll(/`+/g)].map(([run]) => run.length),
			);
			const language: string = node.attrs?.language ?? "";
			const fence = language.includes("`") ? "~~~~" : "`".repeat(longest + 1);
			return `${fence}${language}\n${code}\n${fence}`;
		},
	},
	link: {
		renderMarkdown: (node, helpers) => {
			const { href = "", title } = node.attrs ?? {};
			const address = /[\s()<>\\]/.test(href)
				? `<${href.replaceAll(/[\s<>\\]/g, encodeURIComponent)}>`
				: href;
			const quoted = title
				? ` "${String(title).replaceAll(/["\\]/g, "\\$&")}"`
				: "";
			return `[${helpers.renderChildren(node.content ?? [])}](${address}${quoted})`;
		},
	},
};

/** Two or more blank lines: an empty paragraph for each after the first. */
const BlankLines = Extension.create({
	name: "blankLines",
	parseMarkdown: (token) =>
		Array.from({ length: Number(token.count) }, () => ({
			type: "paragraph",
			content: [],
		})),
});

/** A line of dashes, stars or underscores: text, as there are no rules. */
const Line = Extension.create({
	name: "line",
	parseMarkdown: (token, helpers) => ({
		type: "paragraph",
		content: helpers.parseInline(token.tokens ?? []),
	}),
});

/** The editor's formats: those of the ticket, and nothing else. */
export const descriptionFormats: AnyExtension[] = [
	StarterKit.extend({
		addExtensions() {
			const extensions: AnyExtension[] = this.parent?.() ?? [];
			return extensions.map((extension) => {
				const changes = CHANGES[extension.name];
				return changes ? extension.extend(changes as object) : extension;
			});
		},
	}).configure({
		heading: { levels: [1, 2, 3] },
		horizontalRule: false,
		underline: false,
		// Would show an empty line under a description that ends in a list.
		trailingNode: false,
		link: {
			// "[text](address)" typed, and addresses written in full.
			markdownLinks: true,
			shouldAutoLink: isWebAddress,
			isAllowedUri: isLinkAddress,
			// DescriptionEditor opens them, without giving the page access to ours.
			openOnClick: false,
			HTMLAttributes: { rel: "noopener noreferrer nofollow" },
		},
	}),
];

// ---- Reading

const manager = createManager();

function createManager() {
	const manager = new MarkdownManager({
		extensions: [...descriptionFormats, BlankLines, Line],
	});
	const marked = manager.instance;

	/** How many formats inside a line the text being read is in. */
	let depth = 0;
	function nest<T>(read: () => T): T {
		depth++;
		try {
			return read();
		} finally {
			depth--;
		}
	}

	/** marked's, without the syntax the editor has no format for. */
	class DescriptionTokenizer extends marked.Tokenizer {
		// Each of these is left to `paragraph` or `inlineText` instead.
		override code = () => undefined;
		override html = () => undefined;
		override def = () => undefined;
		override table = () => undefined;
		override lheading = () => undefined;
		override tag = () => undefined;
		override reflink = () => undefined;
		override autolink = () => undefined;
		/** See `readLiteral`. */
		override escape = () => undefined;

		override heading(src: string) {
			const match = /^ {0,3}(#{1,3})[ \t]+([^\n]*\S)[ \t]*(?:\n|$)/.exec(src);
			if (!match) return undefined;
			const [raw, hashes = "", text = ""] = match;
			return {
				type: "heading" as const,
				raw,
				depth: hashes.length,
				text,
				tokens: this.lexer.inline(text),
			};
		}

		override hr(src: string) {
			const line = super.hr(src);
			if (!line) return undefined;
			const [text = ""] = line.raw.split("\n");
			return {
				type: "line",
				raw: text,
				tokens: [literal(text)],
			} as never;
		}

		override paragraph(src: string) {
			const lines = src.split("\n");
			const end = lines.findIndex(
				(line, index) =>
					index > 0 && (!line.trim() || ENDS_PARAGRAPH.test(line)),
			);
			const text = lines.slice(0, end === -1 ? undefined : end).join("\n");
			return {
				type: "paragraph" as const,
				raw: text,
				text,
				tokens: this.lexer.inline(text),
			};
		}

		override link(src: string) {
			if (this.lexer.state.inLink) return undefined;
			const link = super.link(src);
			if (link?.type !== "link" || !isLinkAddress(link.href)) return undefined;
			// marked has taken the backslashes out of the text already.
			const text = this.rules.inline.link.exec(src)?.[1] ?? "";
			this.lexer.state.inLink = true;
			const tokens = nest(() => this.lexer.inlineTokens(text));
			this.lexer.state.inLink = false;
			return { ...link, tokens };
		}

		override url(src: string) {
			const link = super.url(src.split(/[\s<>"`[\]|\\]/, 1)[0] ?? "");
			return link && isWebAddress(link.raw)
				? { ...link, tokens: [literal(link.raw)] }
				: undefined;
		}

		override emStrong(src: string, _masked: string, previous?: string) {
			// marked asks at every place in the text; masking is only for these.
			if (!/^[*_]/.test(src)) return undefined;
			return nest(() => super.emStrong(src, maskLiterals(src), previous));
		}

		override codespan(src: string) {
			const code = super.codespan(src);
			return code?.raw.includes("\n") ? undefined : code;
		}

		override del(src: string, _masked: string, previous?: string) {
			return src.startsWith("~~")
				? nest(() => super.del(src, maskLiterals(src), previous))
				: undefined;
		}

		override br(src: string) {
			const raw = /^ *\n/.exec(src)?.[0];
			return raw ? { type: "br" as const, raw } : undefined;
		}

		/** Text as it is: "&lt;" is what the User typed, not a "<". */
		override inlineText(src: string) {
			const text = super.inlineText(src);
			return text && (literal(text.raw) as never);
		}
	}

	marked.setOptions({ breaks: true, tokenizer: new DescriptionTokenizer() });
	marked.use({
		extensions: [
			{
				name: "literal",
				level: "inline",
				tokenizer: (src, tokens) =>
					readLiteral(
						src,
						tokens.length === 0 || tokens.at(-1)?.type === "br",
						depth > 0,
					),
			},
			{
				name: "blankLines",
				level: "block",
				tokenizer(src, tokens) {
					const [raw = ""] =
						/^(?:[ \t]*\n)+[ \t]*$|^(?:[ \t]*\n)+/.exec(src) ?? [];
					const lines = raw.split("\n").length - 1;
					// List items need marked's own `space` to tell if they are loose.
					if (!this.lexer.state.top || lines < 2) return undefined;
					const atEdge =
						raw.length === src.length ? lines : tokens.length === 0 ? 0 : 2;
					// Tiptap adds these itself, for every second line of a gap.
					const added = Math.max((raw.match(/\n\n/g)?.length ?? 0) - 1, 0);
					return {
						type: "blankLines",
						raw,
						count: Math.max(lines - atEdge - added, 0),
					};
				},
			},
		],
	});
	return manager;
}

/** Everything in a line whose stars and underscores aren't formats. */
const LITERALS = new RegExp(
	[
		/(?<slashes>\\+)(?<special>[`*_~[\]])/,
		/(?<!`)(?<fence>`+)(?!`)[^\n]*?(?<!`)\k<fence>(?!`)/,
		VERBATIM,
		/\[(?:\\.|[^[\]\\\n])*\]\((?:<[^>\n]*>|[^()\n]|\([^()\n]*\))*\)/,
	]
		.map((pattern) => pattern.source)
		.join("|"),
	"gi",
);

/**
 * The text with those blanked out, for marked to find where a format ends. Its
 * own masking misses code that has a backslash or a backtick in it.
 */
const maskLiterals = (text: string) =>
	text.replaceAll(LITERALS, (literal, slashes?: string, special = "") => {
		if (!slashes) return `[${"a".repeat(literal.length - 2)}]`;
		return slashes.length % 2 === 0
			? "+".repeat(slashes.length) + special
			: "+".repeat(literal.length);
	});

/** What a backslash makes plain, besides itself in front of one of these. */
const ESCAPABLE = /^(?:[`*_~[\]]|!(?=\[))/;

/**
 * Text to take as it is at the start of `src`: `VERBATIM`, or what `escapeText`
 * wrote. A backslash counts only where `escapeText` needs one; anywhere else, as
 * in "C:\temp", it is a backslash.
 */
function readLiteral(src: string, lineStart: boolean, inFormat: boolean) {
	if (src.startsWith(SEPARATOR)) return { type: "separator", raw: SEPARATOR };
	const verbatim = VERBATIM_HERE.exec(src)?.[0];
	if (verbatim) return literal(verbatim);

	const [raw = "", before = "", slashes = ""] =
		(lineStart ? /^( *(?:\d{1,9})?)(\\+)/ : /^()(\\+)/).exec(src) ?? [];
	if (!slashes) return undefined;
	const rest = src.slice(raw.length);
	const kept = "\\".repeat(slashes.length >> 1);
	const special = escapable(
		inFormat ? `${rest}*` : rest,
		lineStart ? before : null,
	);
	if (!special) return literal(raw);
	return slashes.length % 2 === 0
		? literal(raw, before + kept)
		: literal(raw + special, before + kept + special);
}

/**
 * The first character of `rest` if a backslash in front of it makes it plain.
 * `before` is what the line starts with so far, spaces and a number, or null
 * further on.
 */
function escapable(rest: string, before: string | null): string | undefined {
	const [line = ""] = rest.split("\n", 1);
	const starts =
		before !== null &&
		(/\d$/.test(before)
			? /^[.)](?=[ \t]|$)/.test(line)
			: BLOCK_START.test(line) && !/^\d/.test(line));
	return starts || ESCAPABLE.test(line) ? line[0] : undefined;
}

function read(markdown: string): JSONContent {
	try {
		return manager.parse(markdown);
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		// Thousands of quotes in quotes overflow the stack: show it as text.
		return {
			type: "doc",
			content: markdown.split("\n").map((text) => ({
				type: "paragraph",
				content: text ? [{ type: "text", text }] : [],
			})),
		};
	}
}

/** The document that a description's Markdown describes. */
export function parseDescription(markdown: string): JSONContent {
	const content = read(markdown).content?.map(withoutRepeats) ?? [];
	return {
		type: "doc",
		content: content.length > 0 ? content : [{ type: "paragraph" }],
	};
}

/** Text can't be bold in bold, as in "**a **b** c**". */
function withoutRepeats(node: JSONContent): JSONContent {
	return {
		...node,
		...(node.content && { content: node.content.map(withoutRepeats) }),
		...(node.marks && {
			marks: node.marks.filter(
				(mark, index, all) =>
					all.findIndex((other) => other.type === mark.type) === index,
			),
		}),
	};
}

// ---- Writing

// Characters that Tiptap's serializer would escape itself go through it as
// noncharacters, which no text can contain, and are put back afterwards.
const GUARDED = "\\`*_[]~&<>";
const guard = (text: string) =>
	text.replaceAll(/[\\`*_[\]~&<>]/g, (character) =>
		String.fromCharCode(0xfdd0 + GUARDED.indexOf(character)),
	);
const unguard = (text: string) =>
	text.replaceAll(
		/[\ufdd0-\ufdd9]/g,
		(character) => GUARDED[character.charCodeAt(0) - 0xfdd0] ?? "",
	);

/** The Markdown for a document: what `parseDescription` reads back as it. */
export function serializeDescription(doc: JSONContent): string {
	return (
		unguard(
			manager
				.serialize(prepare(doc))
				// How Tiptap writes a space at the start of a formatted line.
				.replaceAll(/&#(\d+);/g, (_, code) => String.fromCharCode(code)),
		)
			// Empty paragraphs at the end.
			.replace(/\n+$/, "")
	);
}

/** Escapes a document's text for the serializer, and leaves code as it is. */
function prepare(node: JSONContent, parent?: JSONContent): JSONContent {
	if (!node.content) return node;
	const inItem = parent?.type === "listItem" && parent.content?.[0] === node;
	const children =
		node.type === "codeBlock"
			? node.content
			: joinTexts(
					node.content.flatMap((child, index, all) =>
						moveSpaceOut(child, all[index - 1], all[index + 1]),
					),
				).map(chooseItalic);
	return {
		...node,
		content: children.flatMap((child, index) => {
			if (child.type !== "text") return [prepare(child, node)];
			const text = child.text ?? "";
			const marks = child.marks ?? [];
			const previous = children[index - 1];
			const next = children[index + 1];
			const separator = needsSeparator(child, next)
				? [{ type: "text", text: guard(SEPARATOR) }]
				: [];
			if (node.type === "codeBlock" || hasMark(child, "code")) {
				const code = { ...child, text: text.replaceAll("&", guard("&")) };
				return [code, ...separator];
			}
			if (isBareLink(child, previous, next)) {
				return [{ type: "text", text: guard(text) }];
			}
			const escaped = escapeText(text, {
				lineStart:
					previous?.type !== "text" ||
					marks.some((mark) => !hasMark(previous, mark.type)),
				inItem: inItem && !previous,
				before: previous?.type === "text" || marks.length > 0 ? "*" : "",
				after: comesAfter(child, next, separator.length > 0),
				inLink: hasMark(child, "link"),
			});
			return [{ ...child, text: guard(escaped) }, ...separator];
		}),
	};
}

/** What is written right after a text; "*" stands for any format's mark. */
function comesAfter(
	node: JSONContent,
	next: JSONContent | undefined,
	separated: boolean,
): string {
	if (node.marks?.some((mark) => !next || !hasMark(next, mark.type)))
		return "*";
	if (separated) return SEPARATOR;
	if (next?.type !== "text") return "";
	if (next.marks?.some((mark) => !hasMark(node, mark.type))) {
		return hasMark(next, "link") && !hasMark(node, "link") ? "[" : "*";
	}
	return next.text?.[0] ?? "";
}

const EMPHASIS = ["bold", "italic", "strike"];

/**
 * Formatted text can't start or end with a space in Markdown, so there the
 * space loses its formats, except those that the text next to it has too.
 */
function moveSpaceOut(
	node: JSONContent,
	previous: JSONContent | undefined,
	next: JSONContent | undefined,
): JSONContent[] {
	if (!node.marks?.length) return [node];
	const [, start = "", text = "", end = ""] =
		/^(\s*)(.*?)(\s*)$/s.exec(node.text ?? "") ?? [];
	const between = (
		space: string,
		...others: ReadonlyArray<JSONContent | undefined>
	) => ({
		...node,
		text: space,
		marks: node.marks?.filter(({ type }) =>
			others.every((other) => other && hasMark(other, type)),
		),
	});
	return [
		text ? between(start, previous) : between(start, previous, next),
		{ ...node, text },
		between(end, next),
	].filter((piece) => piece.text);
}

const hasMark = (node: JSONContent, type: string) =>
	node.marks?.some((mark) => mark.type === type) ?? false;

/**
 * Italic in or around bold is written with underscores, as stars run together:
 * "***a* b *c***" isn't read as bold with an italic start and end. Underscores
 * don't work inside a word, so there it is stars after all.
 */
function chooseItalic(
	node: JSONContent,
	index: number,
	all: JSONContent[],
): JSONContent {
	const isItalic = (other: JSONContent | undefined) =>
		other !== undefined && hasMark(other, "italic");
	if (!isItalic(node)) return node;
	let start = index;
	let end = index;
	while (isItalic(all[start - 1])) start--;
	while (isItalic(all[end + 1])) end++;
	const run = all.slice(start, end + 1);
	const isWordAt = (at: number, place: number) =>
		/[\p{L}\p{N}]/u.test(all[at]?.text?.at(place) ?? "");
	const underscore =
		run.some((part) => hasMark(part, "bold")) &&
		!isWordAt(start - 1, -1) &&
		!isWordAt(end + 1, 0);
	return {
		...node,
		marks: node.marks?.map((mark) =>
			mark.type === "italic" ? { ...mark, attrs: { underscore } } : mark,
		),
	};
}

/** Texts next to each other with the same format, as one. */
function joinTexts(nodes: JSONContent[]): JSONContent[] {
	const joined: JSONContent[] = [];
	for (const node of nodes) {
		const last = joined.at(-1);
		if (
			last?.type === "text" &&
			node.type === "text" &&
			JSON.stringify(last.marks ?? []) === JSON.stringify(node.marks ?? [])
		) {
			joined[joined.length - 1] = {
				...last,
				text: `${last.text}${node.text}`,
			};
		} else joined.push(node);
	}
	return joined;
}

/** See `SEPARATOR`. */
function needsSeparator(left: JSONContent, right: JSONContent | undefined) {
	if (right?.type !== "text") return false;
	const emphasis = (node: JSONContent) =>
		EMPHASIS.filter((type) => hasMark(node, type));
	const [before, after] = [emphasis(left), emphasis(right)];
	const ends = before.some((type) => !after.includes(type));
	const starts = after.some((type) => !before.includes(type));
	const last = left.text?.at(-1) ?? "";
	const first = right.text?.[0] ?? "";
	// Code has nothing inside it, so it can't be partly bold.
	if (hasMark(left, "code") && hasMark(right, "code")) return ends || starts;
	if ((!ends && !starts) || /\s/.test(last + first)) return false;
	const isWord = (node: JSONContent, character: string) =>
		!hasMark(node, "code") &&
		!hasMark(node, "link") &&
		/[^\p{P}\p{S}]/u.test(character);
	const [leftIsWord, rightIsWord] = [isWord(left, last), isWord(right, first)];
	return (
		(ends && (starts || (!leftIsWord && rightIsWord))) ||
		(starts && leftIsWord && !rightIsWord)
	);
}

/** Whether a link can be written as only its address, and still be a link. */
function isBareLink(
	node: JSONContent,
	previous: JSONContent | undefined,
	next: JSONContent | undefined,
): boolean {
	const text = node.text ?? "";
	const [link, ...others] = node.marks ?? [];
	if (link?.type !== "link" || others.length > 0 || link.attrs?.title) {
		return false;
	}
	const isPlain = (other: JSONContent | undefined) => !other?.marks?.length;
	return (
		link.attrs?.href === text &&
		manager.instance.Lexer.lexInline(text, manager.instance.defaults)[0]
			?.type === "link" &&
		isPlain(previous) &&
		isPlain(next) &&
		/(?:^|[\s(<])$/.test(previous?.text ?? "") &&
		/^[.,:;!?)>]*(?:\s|$)/.test(next?.text ?? "")
	);
}

/**
 * Puts a backslash before each character that would be read as a format, and
 * no others, so that most text is saved as it was typed.
 */
function escapeText(
	text: string,
	at: {
		lineStart: boolean;
		/** On the first line of a list item. */
		inItem: boolean;
		/** What is next to the text: a format's mark ("*"), a space or nothing. */
		before: string;
		after: string;
		inLink: boolean;
	},
): string {
	let escaped = "";
	let index = 0;
	while (index < text.length) {
		const rest = text.slice(index);
		const verbatim = VERBATIM_HERE.exec(rest)?.[0];
		// A link can't have an image's brackets in its text.
		if (verbatim && !(at.inLink && verbatim.startsWith("!"))) {
			escaped += verbatim;
			index += verbatim.length;
			continue;
		}
		const line = text.slice(0, index);
		const onStart = at.lineStart && /^ *(?:\d{1,9})?$/.test(line) ? line : null;
		const slashes = /^\\+/.exec(rest)?.[0];
		if (slashes) {
			const after = rest.slice(slashes.length) + at.after;
			const doubled = escapable(after, onStart) !== undefined;
			escaped += doubled ? slashes + slashes : slashes;
			index += slashes.length;
			continue;
		}
		if (needsBackslash(rest, line.at(-1) ?? at.before, onStart, at)) {
			escaped += "\\";
		}
		escaped += rest[0];
		index++;
	}
	return escaped;
}

function needsBackslash(
	rest: string,
	previous: string,
	onStart: string | null,
	at: { inItem: boolean; after: string; inLink: boolean },
): boolean {
	const line = rest + at.after;
	if (!escapable(line, onStart)) return false;
	const next = line[1] ?? "";
	const isSpace = (character: string) => /^\s?$/.test(character);
	const isWord = (character: string) => /[\p{L}\p{N}]/u.test(character);
	switch (rest[0]) {
		case "!":
			// Tiptap's serializer does this one.
			return false;
		case "[":
			return at.inLink;
		case "]":
			return at.inLink || next === "(" || next === "*";
		case "~":
			return /[~*]/.test(previous + next);
		case "_":
			return !(isWord(previous) && isWord(next));
		case "*":
			return onStart !== null || !(isSpace(previous) && isSpace(next));
		case "-":
			// A line of dashes is text, but not after a list item's own dash.
			return (
				at.inItem ||
				(/^-(?:[ \t]|$)/.test(line) && !/^-(?:[ \t]*-){2,}[ \t]*$/.test(line))
			);
		default:
			return true;
	}
}
