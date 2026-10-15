import { match } from "ts-pattern";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";

export const createStudioProjectIdEditorItemsItemUidFormSectionIdRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor/items/$itemUid/form/$sectionId"
		| "/my/studio/$projectId/editor/items/$itemUid/form/$sectionId"
		| "/editor-demo/studio/$projectId/editor/items/$itemUid/form/$sectionId",
) => {
	return createFileRoute(routeId)({
		beforeLoad: ({ params }) => {
			if (readSectionsFn("form").some((section) => section.id === params.sectionId)) return;
			throw redirect({
				to: match(routeId)
					.with(
						"/my/studio/$projectId/editor/items/$itemUid/form/$sectionId",
						() =>
							"/my/studio/$projectId/editor/items/$itemUid/form/$sectionId" as const,
					)
					.with(
						"/editor-demo/studio/$projectId/editor/items/$itemUid/form/$sectionId",
						() =>
							"/editor-demo/studio/$projectId/editor/items/$itemUid/form/$sectionId" as const,
					)
					.otherwise(
						() =>
							"/desktop/studio/$projectId/editor/items/$itemUid/form/$sectionId" as const,
					),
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
