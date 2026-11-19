import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";

export const createStudioProjectIdItemsItemUidFormSectionIdRouteFn = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/items/$itemUid/form/$sectionId"
		| "/studio-demo/studio/$projectId/items/$itemUid/form/$sectionId"
	>,
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params, search }) => {
			const admitted = match(params.sectionId)
				.with("conditions", () => search.conditionUid !== undefined)
				.otherwise((id) => readSectionsFn("form").some((section) => section.id === id));
			if (admitted) return;
			throw redirect({
				to: routeId,
				params: {
					...params,
					sectionId: "identity",
				},
				search: true,
				replace: true,
			});
		},
	});
};
