import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { ItemConnectionFilterSchema } from "~studio/graph/schema/ItemConnectionFilterSchema";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";

export const createStudioProjectIdItemsItemUidDetailSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/items/$itemUid/detail/$sectionId"
		| "/studio-demo/studio/$projectId/items/$itemUid/detail/$sectionId"
	>,
) => {
	interface StudioItemDetailRouteSearch {
		readonly ruleSetUid?: number;
		readonly conditionUid?: number;
		readonly counterUid?: number;
		readonly intervalUid?: number;
		readonly productionUid?: number;
		readonly interaction?: number;
		readonly filter?: ItemConnectionFilterSchema.Type;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): StudioItemDetailRouteSearch => ({
			ruleSetUid: IdSchema.safeParse(search.ruleSetUid).data,
			conditionUid: IdSchema.safeParse(search.conditionUid).data,
			productionUid: IdSchema.safeParse(search.productionUid).data,
			counterUid: IdSchema.safeParse(search.counterUid).data,
			intervalUid: IdSchema.safeParse(search.intervalUid).data,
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
