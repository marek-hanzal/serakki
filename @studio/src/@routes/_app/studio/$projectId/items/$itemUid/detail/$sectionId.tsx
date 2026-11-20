import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidDetailSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdItemsItemUidDetailSectionIdRouteFn(
	"/_app/studio/$projectId/items/$itemUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidDetailSectionIdViewFn } = await import(
		"~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/_app/studio/$projectId/items/$itemUid/detail/$sectionId")(
		createStudioProjectIdItemsItemUidDetailSectionIdViewFn(
			"/_app/studio/$projectId/items/$itemUid/detail/$sectionId",
		),
	);
});
