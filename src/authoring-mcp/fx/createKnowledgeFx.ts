import { isMatching, P } from "ts-pattern";
import type { KnowledgeTopicSchema } from "~/authoring-mcp/schema/KnowledgeTopicSchema";
import { Buffer } from "node:buffer";
import { Effect } from "effect";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import type { KnowledgeInputSchema } from "~/authoring-mcp/schema/KnowledgeInputSchema";
import type { KnowledgeSearchInputSchema } from "~/authoring-mcp/schema/KnowledgeSearchInputSchema";

const readByteLimit = 32 * 1024;
const searchByteLimit = 8 * 1024;

interface Section {
	readonly topic: KnowledgeTopicSchema.Type;
	readonly title: string;
	readonly path: readonly string[];
	readonly startLine: number;
	readonly endLine: number;
	readonly body: string;
	readonly hints: readonly string[];
}
interface Document {
	readonly text: string;
	readonly lines: readonly string[];
	readonly sections: readonly Section[];
}

/** Headings inside fenced examples are content, never discovery boundaries. */
const readDocumentFn = (topic: KnowledgeTopicSchema.Type, text: string): Document => {
	const lines = text.replaceAll(/\r\n?/g, "\n").split("\n");
	if (lines.at(-1) === "") lines.pop();
	const headings: Array<{
		index: number;
		title: string;
		path: readonly string[];
	}> = [];
	const ancestors: Array<{
		level: number;
		title: string;
	}> = [];
	let fence:
		| {
				marker: string;
				length: number;
		  }
		| undefined;
	for (const [index, line] of lines.entries()) {
		const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
		if (marker !== null) {
			if (fence === undefined)
				fence = {
					marker: marker[1][0],
					length: marker[1].length,
				};
			else if (
				marker[1][0] === fence.marker &&
				marker[1].length >= fence.length &&
				marker[2].trim() === ""
			)
				fence = undefined;
			continue;
		}
		if (fence !== undefined) continue;
		const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
		if (heading === null) continue;
		const level = heading[1].length;
		while (ancestors.length && (ancestors.at(-1)?.level ?? 0) >= level) ancestors.pop();
		ancestors.push({
			level,
			title: heading[2],
		});
		headings.push({
			index,
			title: heading[2],
			path: ancestors.map((ancestor) => ancestor.title),
		});
	}
	if (headings[0]?.index !== 0)
		headings.unshift({
			index: 0,
			title: topic,
			path: [
				topic,
			],
		});
	const sections = headings.flatMap((heading, index): Section[] => {
		let end = (headings[index + 1]?.index ?? lines.length) - 1;
		while (end >= heading.index && lines[end].trim() === "") end--;
		const contentStart = lines[heading.index]?.startsWith("#")
			? heading.index + 1
			: heading.index;
		const body = lines.slice(contentStart, end + 1).join("\n");
		if (body.trim() === "") return [];
		return [
			{
				topic,
				title: heading.title,
				path: heading.path,
				startLine: heading.index + 1,
				endLine: end + 1,
				body,
				hints: body
					.split("\n")
					.filter((line) => line.startsWith("Hint:"))
					.flatMap((line) =>
						line
							.slice(5)
							.split(",")
							.map((term) => term.trim()),
					),
			},
		];
	});
	return {
		text: text.replaceAll(/\r\n?/g, "\n"),
		lines,
		sections,
	};
};

/** All ranges are admitted before rendering; only fresh scratch ranges are sorted/merged. */
const readContentFn = (
	documents: ReadonlyMap<KnowledgeTopicSchema.Type, Document>,
	input: KnowledgeInputSchema.Type,
):
	| {
			text: string;
	  }
	| {
			error: string;
	  } => {
	if (input.excerpts === undefined)
		return {
			text: documents.get(input.topic ?? "overview")?.text ?? "",
		};
	const grouped = new Map<
		KnowledgeTopicSchema.Type,
		Array<{
			startLine: number;
			endLine: number;
		}>
	>();
	for (const excerpt of input.excerpts) {
		const document = documents.get(excerpt.topic);
		if (
			document === undefined ||
			excerpt.startLine < 1 ||
			excerpt.endLine < excerpt.startLine ||
			excerpt.endLine > document.lines.length
		)
			return {
				error: `Invalid ${excerpt.topic} range ${excerpt.startLine}–${excerpt.endLine}; topic has ${document?.lines.length ?? 0} lines. Use 1-based inclusive bounds.`,
			};
		const ranges = grouped.get(excerpt.topic) ?? [];
		ranges.push({
			startLine: excerpt.startLine,
			endLine: excerpt.endLine,
		});
		grouped.set(excerpt.topic, ranges);
	}
	const blocks: string[] = [];
	for (const [topic, ranges] of grouped) {
		const document = documents.get(topic);
		if (document === undefined) continue;
		ranges.sort(
			(first, second) => first.startLine - second.startLine || first.endLine - second.endLine,
		);
		const merged: Array<{
			startLine: number;
			endLine: number;
		}> = [];
		for (const range of ranges) {
			const previous = merged.at(-1);
			if (previous !== undefined && range.startLine <= previous.endLine)
				previous.endLine = Math.max(previous.endLine, range.endLine);
			else
				merged.push({
					...range,
				});
		}
		for (const range of merged)
			blocks.push(
				[
					`## ${topic} — lines ${range.startLine}–${range.endLine} of ${document.lines.length}`,
					"",
					...document.lines
						.slice(range.startLine - 1, range.endLine)
						.map((line, index) => `${range.startLine + index} | ${line}`),
				].join("\n"),
			);
	}
	return {
		text: blocks.join("\n\n"),
	};
};

const readPreviewFn = (body: string): string => {
	const prose = body
		.split("\n")
		.filter(
			(line) =>
				line.trim() !== "" &&
				!line.startsWith("Hint:") &&
				!line.startsWith("Schemas:") &&
				!line.startsWith("Schema:"),
		)
		.join(" ");
	const characters = [
		...prose.replaceAll(/\s+/g, " "),
	];
	return characters.length <= 240 ? characters.join("") : `${characters.slice(0, 239).join("")}…`;
};

/** Each query keeps its own relevance order; round-robin avoids starving another query. */
const readSearchTextFn = (
	ranked: readonly (readonly Section[])[],
	queries: readonly string[],
	limit: number,
): string => {
	const matched = new Map<Section, number[]>();
	for (const [queryIndex, sections] of ranked.entries())
		for (const section of sections) {
			const matches = matched.get(section) ?? [];
			matches.push(queryIndex + 1);
			matched.set(section, matches);
		}
	const selected: Section[] = [];
	const seen = new Set<Section>();
	const depth = Math.max(0, ...ranked.map((sections) => sections.length));
	for (let rank = 0; rank < depth && selected.length < limit; rank++)
		for (const sections of ranked) {
			const section = sections[rank];
			if (section === undefined || seen.has(section) || selected.length >= limit) continue;
			seen.add(section);
			selected.push(section);
		}
	const queryText = queries
		.map((query, index) => `${index + 1}. ${JSON.stringify(query)}`)
		.join("\n");
	const blocks: string[] = [];
	for (const section of selected) {
		const block = `## ${section.topic} — ${section.path.join(" > ")}\nLines: ${section.startLine}–${section.endLine} (1-based, inclusive)\nMatched queries: ${matched.get(section)?.join(", ")}\nPreview: ${readPreviewFn(section.body)}`;
		// Reserve the bounded summary before admitting one more whole result.
		if (
			Buffer.byteLength(`${queryText}\n\n${blocks.join("\n\n")}\n\n${block}`, "utf8") >
			searchByteLimit - 512
		)
			break;
		blocks.push(block);
	}
	return [
		`Knowledge search: ${matched.size} matching sections; showing ${blocks.length}. ${matched.size - blocks.length} omitted by result/8 KiB limits.`,
		queryText,
		...blocks,
		"Fetch exact ranges with knowledge({ excerpts: [{ topic, startLine, endLine }] }). Addresses belong to this running handbook build.",
	].join("\n\n");
};

/** One pinned handbook corpus owns both fuzzy discovery and exact line reads. */
export const createKnowledgeFx = Effect.fn("createKnowledgeFx")(
	(sources: Readonly<Record<KnowledgeTopicSchema.Type, string>>) =>
		Effect.sync(() => {
			const documents = new Map<KnowledgeTopicSchema.Type, Document>();
			const topics: readonly KnowledgeTopicSchema.Type[] = [
				"overview",
				"authoring",
				"gameplay",
				"patterns",
				"board",
			];
			for (const topic of topics) documents.set(topic, readDocumentFn(topic, sources[topic]));
			const searchFn = createFuzzySearchFn({
				candidates: [
					...documents.values(),
				].flatMap((document) =>
					document.sections.map((section) => ({
						terms: [
							section.title,
						],
						keywordTerms: section.hints,
						relatedTerms: section.path.slice(0, -1),
						descriptionTerms: [
							section.body,
						],
						value: section,
					})),
				),
			});
			return {
				readFx: Effect.fn("readKnowledgeFx")((input: KnowledgeInputSchema.Type) =>
					Effect.suspend(() => {
						const result = readContentFn(documents, input);
						if (
							isMatching(
								{
									error: P._,
								},
								result,
							)
						)
							return Effect.fail(new Error(result.error));
						if (Buffer.byteLength(result.text, "utf8") > readByteLimit)
							return Effect.fail(
								new Error(
									"Knowledge response exceeds 32 KiB. Request smaller or fewer excerpts; no partial content was returned.",
								),
							);
						return Effect.succeed(result.text);
					}),
				),
				searchFx: Effect.fn("searchKnowledgeFx")((input: KnowledgeSearchInputSchema.Type) =>
					Effect.sync(() => {
						const queries = [
							...new Map(
								input.queries.map((query) => [
									query.trim().toLowerCase(),
									query.trim(),
								]),
							).values(),
						];
						return readSearchTextFn(
							queries.map((query) => searchFn(query)),
							queries,
							input.limit,
						);
					}),
				),
			} satisfies createKnowledgeFx.Result;
		}),
);
export namespace createKnowledgeFx {
	export interface Result {
		readonly readFx: (input: KnowledgeInputSchema.Type) => Effect.Effect<string, Error>;
		readonly searchFx: (input: KnowledgeSearchInputSchema.Type) => Effect.Effect<string>;
	}
}
