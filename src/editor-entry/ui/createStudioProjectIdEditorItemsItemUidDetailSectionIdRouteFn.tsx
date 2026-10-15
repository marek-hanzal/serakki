import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ItemConnectionFilterSchema } from "~/graph/schema/ItemConnectionFilterSchema";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";

export const createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId"
		| "/my/studio/$projectId/editor/items/$itemUid/detail/$sectionId"
		| "/editor-demo/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
) => {
	interface EditorItemDetailRouteSearch {
		readonly filter?: ItemConnectionFilterSchema.Type;
	}
	return createFileRoute(routeId)({
		validateSearch: (search): EditorItemDetailRouteSearch => ({
			filter: ItemConnectionFilterSchema.options.find((filter) => filter === search.filter),
		}),
		beforeLoad: ({ params }) => {
			if (readSectionsFn().some((section) => section.id === params.sectionId)) return;
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
						() =>
							"/my/studio/$projectId/editor/items/$itemUid/detail/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
						() =>
							"/editor-demo/studio/$projectId/editor/items/$itemUid/detail/$sectionId" as const,
					)
					.otherwise(
						() =>
							"/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId" as const,
					),
				params: {
					...params,
					sectionId: "identity",
				},
				replace: true,
			});
		},
	});
};
