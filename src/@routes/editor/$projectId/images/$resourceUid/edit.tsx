import { createFileRoute, getRouteApi, useSearch } from "@tanstack/react-router";

import { EditorPngEdit } from "~/resource-authoring/ui/EditorPngEdit";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/edit")({
	component: () => {
		const { resourceUid } = getRouteApi(
			"/editor/$projectId/images/$resourceUid/edit",
		).useParams();
		const search = useSearch({
			from: "/editor/$projectId/images",
		});
		return (
			<EditorPngEdit
				key={resourceUid}
				filter={search.filter ?? "all"}
				query={search.query ?? ""}
				resourceUid={resourceUid}
				type="image"
			/>
		);
	},
});
