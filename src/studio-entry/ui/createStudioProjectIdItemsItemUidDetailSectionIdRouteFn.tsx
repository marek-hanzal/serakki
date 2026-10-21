import { createFileRoute, redirect } from "@tanstack/react-router";
import { ItemConnectionFilterSchema } from "~/graph/schema/ItemConnectionFilterSchema";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";

export const createStudioProjectIdItemsItemUidDetailSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/items/$itemUid/detail/$sectionId"
		| "/my/studio/$projectId/items/$itemUid/detail/$sectionId"
		| "/studio-demo/studio/$projectId/items/$itemUid/detail/$sectionId",
) => {
	interface StudioItemDetailRouteSearch {
		readonly filter?: ItemConnectionFilterSchema.Type;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): StudioItemDetailRouteSearch => ({
			filter: ItemConnectionFilterSchema.options.find((filter) => filter === search.filter),
		}),
		beforeLoad: ({ params }) => {
			if (readSectionsFn().some((section) => section.id === params.sectionId)) return;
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
