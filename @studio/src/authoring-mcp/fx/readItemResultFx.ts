import { Effect, Order } from "effect";
import { readSingleLineValueFn } from "~studio/single-line-text/fn/readSingleLineValueFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { McpReadSuggestionError } from "~studio/authoring-mcp/error/McpReadSuggestionError";
import { readItemEntriesFn } from "~studio/authoring-mcp/fn/readItemEntriesFn";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import type { ItemReadInputSchema } from "~studio/authoring-mcp/schema/ItemReadInputSchema";
import type { ItemEntryCollectionSchema } from "~studio/item-authoring/schema/ItemEntryCollectionSchema";
import { searchFn } from "~studio/item-authoring/fn/searchFn";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

/** Admit exact stored identities before any single-item projection. */
const readItemFx = Effect.fn("readMcpItemFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	itemUid: number,
) {
	const item = project.config.itemById.get(itemUid);
	if (item !== undefined) return item;
	const items = Array.from(project.config.itemById.values()).sort((left, right) =>
		Order.String(left.title, right.title),
	);
	const suggestions = searchFn(items, String(itemUid)).slice(0, 3);
	const message = `Item ${readSingleLineValueFn(itemUid)} does not exist in the open project.`;
	if (suggestions.length === 0) return yield* Effect.fail(new Error(message));
	return yield* Effect.fail(
		new McpReadSuggestionError({
			message: `${message} Did you mean ${suggestions.map(({ title }) => JSON.stringify(title)).join(", ")}?`,
			suggestions: suggestions.map(({ uid }) => ({
				name: "item_read",
				arguments: {
					itemUid: uid,
				},
			})),
		}),
	);
});

/** Identity, appearance Material, the complete description and the entry counts of non-empty authored collections. */
const readItemSummaryFn = (item: ItemSchema.Type) => {
	const counts = {
		counters: item.counters?.length ?? 0,
		conditions: item.conditions.length,
		"production.lines": item.production?.lines.length ?? 0,
		interval: item.interval?.length ?? 0,
		interactions: item.interactions?.length ?? 0,
	};
	return {
		uid: item.uid,
		title: item.title,
		ui: item.ui,
		trigger: item.trigger,
		materialUid: item.artwork.materialUid,
		...(item.groups === undefined
			? {}
			: {
					groups: item.groups,
				}),
		...(item.description === undefined
			? {}
			: {
					description: item.description,
				}),
		sections: Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0)),
	};
};

const readItemEntriesResultFx = Effect.fn("readItemEntriesResultFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	item: ItemSchema.Type,
	at: ItemEntryCollectionSchema.Type,
	uid: number | undefined,
) {
	const view = readItemEntriesFn({
		config: project.config,
		item,
		at,
		uid,
	});
	if (view === undefined)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: `Item ${item.uid}, ${at} ${uid}: Entry does not exist; item_read({ itemUid, at }) lists the entries.`,
			}),
		);
	return readMcpJsonResultFn({
		token: project.token,
		itemUid: item.uid,
		at,
		...(uid === undefined
			? {}
			: {
					uid,
				}),
		...view,
	});
});

/** The item_read projection: summary, selected top-level fields, a collection index or one addressed entry. */
export const readItemResultFx = Effect.fn("readItemResultFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	{ itemUid, fields, at, uid }: ItemReadInputSchema.Type,
) {
	const item = yield* readItemFx(project, itemUid);
	if (at !== undefined) return yield* readItemEntriesResultFx(project, item, at, uid);
	if (fields === undefined)
		return readMcpJsonResultFn({
			token: project.token,
			...readItemSummaryFn(item),
		});
	return readMcpJsonResultFn({
		token: project.token,
		fields,
		item: Object.fromEntries(
			fields
				.filter((field) => Object.hasOwn(item, field))
				.map((field) => [
					field,
					item[field],
				]),
		),
	});
});
