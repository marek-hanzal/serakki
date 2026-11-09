import { createFileRoute, redirect } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { ItemConnectionFilterSchema } from "~/graph/schema/ItemConnectionFilterSchema";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";

export const createStudioProjectIdItemsItemUidDetailSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/items/$itemUid/detail/$sectionId"
		| "/studio-demo/studio/$projectId/items/$itemUid/detail/$sectionId",
) => {
	interface StudioItemDetailRouteSearch {
		readonly ruleSetUid?: string;
		readonly conditionUid?: string;
		readonly counterUid?: string;
		readonly intervalUid?: string;
		readonly productionUid?: string;
		readonly interaction?: number;
		readonly filter?: ItemConnectionFilterSchema.Type;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): StudioItemDetailRouteSearch => ({
			ruleSetUid:
				typeof search.ruleSetUid === "string" && search.ruleSetUid.length > 0
					? search.ruleSetUid
					: undefined,
			conditionUid:
				typeof search.conditionUid === "string" && search.conditionUid.length > 0
					? search.conditionUid
					: undefined,
			productionUid:
				typeof search.productionUid === "string" && search.productionUid.length > 0
					? search.productionUid
					: undefined,
			counterUid:
				typeof search.counterUid === "string" && search.counterUid.length > 0
					? search.counterUid
					: undefined,
			intervalUid:
				typeof search.intervalUid === "string" && search.intervalUid.length > 0
					? search.intervalUid
					: undefined,
			interaction:
				typeof search.interaction === "number" &&
				Number.isInteger(search.interaction) &&
				search.interaction >= 0
					? search.interaction
					: undefined,
			filter: ItemConnectionFilterSchema.options.find((filter) => filter === search.filter),
		}),
		beforeLoad: ({ params, search }) => {
			const admitted = match(params.sectionId)
				.with("conditions", () => search.conditionUid !== undefined)
				.otherwise((id) => readSectionsFn().some((section) => section.id === id));
			if (admitted) return;
			throw redirect({
				to: routeId,
				params: {
					...params,
					sectionId: "identity",
				},
				replace: true,
			});
		},
	});
};
