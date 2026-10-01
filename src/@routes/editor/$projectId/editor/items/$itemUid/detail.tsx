import { createFileRoute, getRouteApi, Outlet, useParams } from "@tanstack/react-router";

import { Detail } from "~/item-authoring/ui/Detail";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";

export const Route = createFileRoute("/editor/$projectId/editor/items/$itemUid/detail")({
	component: () => {
		const { itemUid } = getRouteApi(
			"/editor/$projectId/editor/items/$itemUid/detail",
		).useParams();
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
});
