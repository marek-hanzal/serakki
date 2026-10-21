import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidFormSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdItemsItemUidFormSectionIdRouteFn";
export const Route = createStudioProjectIdItemsItemUidFormSectionIdRouteFn(
	"/my/studio/$projectId/items/$itemUid/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidFormSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdItemsItemUidFormSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/items/$itemUid/form/$sectionId")(
		createStudioProjectIdItemsItemUidFormSectionIdViewFn(
			"/my/studio/$projectId/items/$itemUid/form/$sectionId",
		),
	);
});
