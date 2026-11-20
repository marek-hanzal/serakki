import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidFormSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidFormSectionIdRouteFn";
export const Route = createStudioProjectIdItemsItemUidFormSectionIdRouteFn(
	"/_app/studio/$projectId/items/$itemUid/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidFormSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdItemsItemUidFormSectionIdViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/items/$itemUid/form/$sectionId")(
		createStudioProjectIdItemsItemUidFormSectionIdViewFn(
			"/_app/studio/$projectId/items/$itemUid/form/$sectionId",
		),
	);
});
