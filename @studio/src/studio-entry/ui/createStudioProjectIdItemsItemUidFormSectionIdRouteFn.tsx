import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";

export const createStudioProjectIdItemsItemUidFormSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/_app/studio/$projectId/items/$itemUid/form/$sectionId"
		| "/studio-demo/studio/$projectId/items/$itemUid/form/$sectionId"
	>,
) => {
	const Route = createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			const admitted = match(params.sectionId)
				.with("conditions", () => search.conditionUid !== undefined)
				.otherwise((id) => readSectionsFn("form").some((section) => section.id === id));
			if (admitted) return;
			throw Route.redirect({
				params: {
					...params,
					sectionId: "identity",
				},
				search: true,
				replace: true,
			});
		},
	});
	return Route;
};
