import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, Outlet, useParams } from "@tanstack/react-router";
import { Detail } from "~studio/item-authoring/ui/Detail";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";

const route = getRouteApi("/_app/studio/$projectId/items/$itemUid/detail");

export const StudioProjectIdItemsItemUidDetailView = createClientOnlyFn(() => {
	const { itemUid } = route.useParams();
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
});
