import { createFileRoute, Outlet, useMatchRoute, useSearch } from "@tanstack/react-router";

import { EditorImageSectionHelp } from "~/image-authoring/ui/EditorImageSectionHelp";
import { EditorPngDetail } from "~/resource-authoring/ui/EditorPngDetail";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail")({
	component: () => {
		const { projectId, resourceUid } = Route.useParams();
		const matchRouteFn = useMatchRoute();
		const search = useSearch({
			from: "/editor/$projectId/images",
		});
		const detailParams = {
			projectId,
			resourceUid,
		};
		const section =
			(
				[
					"usage",
					"notes",
					"delete",
				] as const
			).find(
				(section) =>
					matchRouteFn({
						to: `/editor/$projectId/images/$resourceUid/detail/${section}`,
						params: detailParams,
						pending: false,
						includeSearch: false,
					}) !== false,
			) ?? "overview";
		return (
			<EditorPngDetail
				type="image"
				help={EditorImageSectionHelp[section]}
				contentMode={section === "overview" || section === "notes" ? "viewport" : "scroll"}
				filter={search.filter ?? "all"}
				query={search.query ?? ""}
				resourceUid={resourceUid}
			>
				<Outlet />
			</EditorPngDetail>
		);
	},
});
