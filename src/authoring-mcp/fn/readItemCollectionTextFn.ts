import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Order } from "effect";

import { searchFn } from "~/item-authoring/fn/searchFn";
import type { ItemCollectionInputSchema } from "~/authoring-mcp/schema/ItemCollectionInputSchema";

const descriptionPreviewLength = 240;

const readDescriptionPreviewFn = (description: string) => {
	let end = 0;
	let length = 0;
	for (const character of description) {
		if (length === descriptionPreviewLength) break;
		end += character.length;
		length++;
	}
	const preview = description.slice(0, end).replaceAll(/\s+/gu, " ").trimEnd();
	return end < description.length ? `${preview}… (truncated)` : preview;
};

/** Filters, pages, and formats one item_collection response. */
export const readItemCollectionTextFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: ItemCollectionInputSchema.Type,
) => {
	const items = Array.from(project.config.itemById.values()).sort((left, right) =>
		Order.String(left.title, right.title),
	);
	const matches = input.query === undefined ? items : searchFn(items, input.query);
	const totalPages = Math.ceil(matches.length / input.limit);
	const pageItems = matches.slice((input.page - 1) * input.limit, input.page * input.limit);
	const hasPreviousPage = input.page > 1;
	const hasNextPage = input.page * input.limit < matches.length;
	const renderedItems = pageItems
		.map((item) =>
			[
				`- ${item.title}`,
				`  UID: ${item.uid}`,
				`  UI: ${item.ui}`,
				`  Trigger: ${item.trigger}`,
				`  Appearance: Material ${item.artwork.materialUid}`,
				...(item.artwork.alternatives ?? []).map(
					(alternative, index) =>
						`  Variant ${index + 1}: ${item.conditions.find(({ uid }) => uid === alternative.conditionUid)?.title ?? "Missing Condition"} (${alternative.conditionUid}) → Material ${alternative.materialUid}`,
				),
				...((item.groups?.length ?? 0) === 0
					? []
					: [
							`  Groups: ${(item.groups ?? []).map((group) => JSON.stringify(group)).join(", ")}`,
						]),
				...(item.description === undefined
					? []
					: [
							`  Description preview: ${readDescriptionPreviewFn(item.description)}`,
						]),
				`  Read: item_read(${JSON.stringify({
					itemUid: item.uid,
					format: "json",
				})})`,
			].join("\n"),
		)
		.join("\n\n");
	return [
		"Item collection",
		`Token: ${project.token}`,
		`Project ID: ${project.projectId}`,
		`Project items: ${items.length}`,
		`Matched items: ${matches.length}`,
		`Page: ${input.page}`,
		`Total pages: ${totalPages}`,
		`Limit: ${input.limit}`,
		`Returned items: ${pageItems.length}`,
		`Has previous page: ${hasPreviousPage}`,
		`Has next page: ${hasNextPage}`,
		...(hasPreviousPage
			? [
					`Previous page: ${input.page - 1}`,
				]
			: []),
		...(hasNextPage
			? [
					`Next page: ${input.page + 1}`,
				]
			: []),
		"",
		"Items:",
		renderedItems || "- none",
	].join("\n");
};
