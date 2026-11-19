import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidDetailSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdItemsItemUidDetailSectionIdRouteFn(
	"/studio-demo/studio/$projectId/items/$itemUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidDetailSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/studio-demo/studio/$projectId/items/$itemUid/detail/$sectionId")(
		createStudioProjectIdItemsItemUidDetailSectionIdViewFn(
			"/studio-demo/studio/$projectId/items/$itemUid/detail/$sectionId",
		),
	);
});
