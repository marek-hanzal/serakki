import { createLazyRoute } from "@tanstack/react-router";
import { createStudioProjectIdItemsItemUidDetailSectionIdRouteFn } from "~/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdRouteFn";
export const Route = createStudioProjectIdItemsItemUidDetailSectionIdRouteFn(
	"/my/studio/$projectId/items/$itemUid/detail/$sectionId",
).lazy(async () => {
	const { createStudioProjectIdItemsItemUidDetailSectionIdViewFn } = await import(
		"~/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdViewFn"
	);
	return createLazyRoute("/my/studio/$projectId/items/$itemUid/detail/$sectionId")(
		createStudioProjectIdItemsItemUidDetailSectionIdViewFn(
			"/my/studio/$projectId/items/$itemUid/detail/$sectionId",
		),
	);
});
