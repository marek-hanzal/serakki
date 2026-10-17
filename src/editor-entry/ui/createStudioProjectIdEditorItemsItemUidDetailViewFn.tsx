import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, Outlet, useParams } from "@tanstack/react-router";
import { Detail } from "~/item-authoring/ui/Detail";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";

export const createStudioProjectIdEditorItemsItemUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/editor/items/$itemUid/detail"
			| "/my/studio/$projectId/editor/items/$itemUid/detail"
			| "/editor-demo/studio/$projectId/editor/items/$itemUid/detail",
	) => {
		return {
			component: () => {
				const { itemUid } = getRouteApi(routeId).useParams();
				const params = useParams({
					strict: false,
				});
				const sectionId = readSectionIdFn(params.sectionId);
				return (
					<Detail
						sectionId={sectionId}
						uid={itemUid}
					>
						<Outlet />
					</Detail>
				);
			},
		};
	},
);
