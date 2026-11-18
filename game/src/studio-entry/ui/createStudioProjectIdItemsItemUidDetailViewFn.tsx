import type { StudioFileRouteId } from "~/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, Outlet, useParams } from "@tanstack/react-router";
import { Detail } from "~/item-authoring/ui/Detail";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";

export const createStudioProjectIdItemsItemUidDetailViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/items/$itemUid/detail"
			| "/studio-demo/studio/$projectId/items/$itemUid/detail"
		>,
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
