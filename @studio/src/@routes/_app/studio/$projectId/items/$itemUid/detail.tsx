import { createFileRoute, createLazyRoute, Outlet, useParams } from "@tanstack/react-router";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
export const Route = createFileRoute("/_app/studio/$projectId/items/$itemUid/detail")({}).lazy(
	async () => {
		const { Detail } = await import("~studio/item-authoring/ui/Detail");
		return createLazyRoute("/_app/studio/$projectId/items/$itemUid/detail")({
			component: () => {
				const { itemUid } = Route.useParams();
				const params = useParams({
					strict: false,
				});
				return (
					<Detail
						sectionId={readSectionIdFn(params.sectionId)}
						uid={itemUid}
					>
						<Outlet />
					</Detail>
				);
			},
		});
	},
);
