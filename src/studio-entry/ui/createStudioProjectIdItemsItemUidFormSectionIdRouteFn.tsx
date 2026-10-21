import { createFileRoute, redirect } from "@tanstack/react-router";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";

export const createStudioProjectIdItemsItemUidFormSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/items/$itemUid/form/$sectionId"
		| "/my/studio/$projectId/items/$itemUid/form/$sectionId"
		| "/studio-demo/studio/$projectId/items/$itemUid/form/$sectionId",
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (readSectionsFn("form").some((section) => section.id === params.sectionId)) return;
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
