import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidFormSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdItemsItemUidFormSectionIdRouteFn";
export const Route = createStudioProjectIdItemsItemUidFormSectionIdRouteFn(
	"/studio-demo/studio/$projectId/items/$itemUid/form/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidFormSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdItemsItemUidFormSectionIdViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/items/$itemUid/form/$sectionId")(
		createStudioProjectIdItemsItemUidFormSectionIdViewFn(
			"/studio-demo/studio/$projectId/items/$itemUid/form/$sectionId",
		),
	);
});
