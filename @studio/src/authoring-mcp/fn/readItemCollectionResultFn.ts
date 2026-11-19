import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readStaleCollectionPageResultFn } from "~studio/authoring-mcp/fn/readStaleCollectionPageResultFn";
import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import type { CallToolResult } from "@modelcontextprotocol/server";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Order } from "effect";

import { searchFn } from "~studio/item-authoring/fn/searchFn";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { readCollectionPageCallsFn } from "~studio/authoring-mcp/fn/readCollectionPageCallsFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import type { ItemCollectionInputSchema } from "~studio/authoring-mcp/schema/ItemCollectionInputSchema";

const descriptionPreviewLength = 240;

const readDescriptionPreviewFn = (description: string) => {
	let end = 0;
	let length = 0;
	for (const character of description) {
		if (length === descriptionPreviewLength) break;
		end += character.length;
		length++;
	}
	const preview = description
		.slice(0, end)
		.replaceAll(/[\s\u001c-\u001e\u0085]+/gu, " ")
		.trimEnd();
	return end < description.length ? `${preview}… (truncated)` : preview;
};

/** Filters, pages, and formats one item_collection response. */
export const readItemCollectionResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: ItemCollectionInputSchema.Type,
): CallToolResult => {
	const stale = readStaleCollectionPageResultFn("item_collection", input, project.token);
	if (stale !== undefined) return stale;
	const items = Array.from(project.config.itemById.values()).sort((left, right) =>
		Order.String(left.title, right.title),
	);
	const matches = input.query === undefined ? items : searchFn(items, input.query);
	const totalPages = Math.ceil(matches.length / input.limit);
	const pageItems = matches.slice((input.page - 1) * input.limit, input.page * input.limit);
	const { calls: navigation, pageLines } = readCollectionPageCallsFn(
		"item_collection",
		input,
		project.token,
		totalPages,
	);
	const { previous, continue: next } = navigation;
	const entries = pageItems.map((item) => ({
		item,
		descriptionPreview:
			item.description === undefined ? undefined : readDescriptionPreviewFn(item.description),
		read: {
			name: "item_read",
			arguments: {
				token: project.token,
				collection: {
					query: input.query?.trim(),
					limit: input.limit,
				},
				itemUid: item.uid,
				format: input.response === "full" ? "json" : "text",
			},
		},
	}));
	if (input.response !== "full")
		return readAuthoringTextResultFn(
			`Item collection: ${pageItems.length} of ${matches.length} matches; page ${input.page}/${totalPages}; limit ${input.limit}. Identities: structuredContent.matches; same-index detail calls: structuredContent.reads. Pagination: structuredContent.previous/continue.`,
			project.token,
			{
				matches: entries.map(({ item }) => ({
					uid: item.uid,
					title: item.title,
				})),
				reads: entries.map(({ read }) => read),
				page: input.page,
				totalPages,
				total: matches.length,
				returned: pageItems.length,
				...navigation,
			},
		);
	const renderedItems = entries
		.map(({ item, read, descriptionPreview }) =>
			[
				`- ${readSingleLineValueFn(item.title)}`,
				`  UID: ${readSingleLineValueFn(item.uid)}`,
				`  UI: ${item.ui}`,
				`  Trigger: ${item.trigger}`,
				`  Appearance: Material ${readSingleLineValueFn(item.artwork.materialUid)}`,
				...(item.artwork.alternatives ?? []).map((alternative, index) => {
					const condition = item.conditions.find(
						({ uid }) => uid === alternative.conditionUid,
					);
					const title = readSingleLineValueFn(condition?.title ?? "Missing Condition");
					return `  Variant ${index + 1}: ${title} (${readSingleLineValueFn(alternative.conditionUid)}) → Material ${readSingleLineValueFn(alternative.materialUid)}`;
				}),
				...((item.groups?.length ?? 0) === 0
					? []
					: [
							`  Groups: ${(item.groups ?? []).map((group) => escapeJsonLineSeparatorsFn(JSON.stringify(group))).join(", ")}`,
						]),
				...(descriptionPreview === undefined
					? []
					: [
							`  Description preview: ${descriptionPreview}`,
						]),
				`  Read: ${formatMcpToolCallFn(read)}`,
			].join("\n"),
		)
		.join("\n\n");
	const text = [
		"Item collection",
		`Token: ${project.token}`,
		`Project ID: ${readSingleLineValueFn(project.projectId)}`,
		`Project items: ${items.length}`,
		`Matched items: ${matches.length}`,
		`Page: ${input.page}`,
		`Total pages: ${totalPages}`,
		`Limit: ${input.limit}`,
		`Returned items: ${pageItems.length}`,
		`Has previous page: ${previous !== undefined}`,
		`Has next page: ${next !== undefined}`,
		...pageLines,
		"",
		"Items:",
		renderedItems || "- none",
	].join("\n");
	return readAuthoringTextResultFn(text, project.token, {
		matches: entries.map(({ item, descriptionPreview }) => ({
			uid: item.uid,
			title: item.title,
			ui: item.ui,
			trigger: item.trigger,
			groups: item.groups ?? [],
			materialUid: item.artwork.materialUid,
			descriptionPreview,
		})),
		reads: entries.map(({ read }) => read),
		...navigation,
	});
};
