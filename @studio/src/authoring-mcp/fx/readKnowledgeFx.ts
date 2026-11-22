import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { KnowledgeCatalog } from "~studio/authoring-mcp/constant/KnowledgeCatalog";
import type { KnowledgeInputSchema } from "~studio/authoring-mcp/schema/KnowledgeInputSchema";

interface Heading {
	readonly level: number;
	readonly title: string;
	/** Titles from the topmost ancestor heading down to this one. */
	readonly path: readonly string[];
	readonly line: number;
}

/** Headings inside fenced examples are content, never section boundaries. */
const readHeadingsFn = (lines: readonly string[]): readonly Heading[] => {
	const headings: Heading[] = [];
	let fenced = false;
	for (const [line, text] of lines.entries()) {
		if (/^ {0,3}(```|~~~)/.test(text)) fenced = !fenced;
		const heading = fenced ? null : /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(text);
		if (heading === null) continue;
		const level = heading[1].length;
		const title = heading[2];
		const parent = headings.findLast((candidate) => candidate.level < level);
		headings.push({
			level,
			title,
			path: [
				...(parent?.path ?? []),
				title,
			],
			line,
		});
	}
	return headings;
};

/** The overview ends with every described topic and its `##` section titles. */
const readOverviewIndexFn = () =>
	[
		"## Topics",
		"",
		"Read a topic with `knowledge({ topic })` and one of its sections with `knowledge({ topic, section })`.",
		"",
		...KnowledgeCatalog.flatMap((entry) =>
			isMatching(
				{
					description: P.string,
				},
				entry,
			)
				? [
						`- \`${entry.topic}\`: ${entry.description} Sections: ${readHeadingsFn(
							entry.text.split("\n"),
						)
							.filter(({ level }) => level === 2)
							.map(({ title }) => title)
							.join("; ")}.`,
					]
				: [],
		),
	].join("\n");

/** One bundled handbook topic, or one heading of it with its subsections, as Markdown. */
export const readKnowledgeFx = Effect.fn("readKnowledgeFx")(function* ({
	topic,
	section,
}: KnowledgeInputSchema.Type) {
	const source = KnowledgeCatalog.find((entry) => entry.topic === topic);
	// The input schema enumerates exactly these topics, so a miss is a broken catalog.
	if (source === undefined)
		return yield* Effect.die(new Error(`Knowledge topic "${topic}" is not bundled.`));
	const text =
		topic === "overview"
			? `${source.text.trimEnd()}\n\n${readOverviewIndexFn()}\n`
			: source.text;
	if (section === undefined) return text;
	const lines = text.split("\n");
	const headings = readHeadingsFn(lines);
	const query = section.split(">").map((part) => part.trim().toLowerCase());
	const matches = headings.filter(
		({ path }) =>
			query.length <= path.length &&
			path.slice(-query.length).every((title, index) => title.toLowerCase() === query[index]),
	);
	const [match, ...others] = matches;
	if (match === undefined)
		return yield* Effect.fail(
			new Error(
				`Topic "${topic}" has no section "${section}". Sections: ${headings.map(({ level, title }) => `${"#".repeat(level)} ${title}`).join("; ")}.`,
			),
		);
	if (others.length > 0)
		return yield* Effect.fail(
			new Error(
				`Section "${section}" matches several headings of topic "${topic}": ${matches.map(({ path }) => path.join(" > ")).join("; ")}. Pass a longer heading path.`,
			),
		);
	const end =
		headings.find((heading) => heading.line > match.line && heading.level <= match.level)
			?.line ?? lines.length;
	return `${lines.slice(match.line, end).join("\n").trimEnd()}\n`;
});
