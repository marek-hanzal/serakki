import { createFileRoute, useSearch, getRouteApi } from "@tanstack/react-router";

import { EditorVisualEdit } from "~/resource-authoring/ui/EditorVisualEdit";

export const Route = createFileRoute("/editor/$projectId/artwork/$resourceUid/edit")({
	component: () => {
		const { resourceUid } = getRouteApi(
			"/editor/$projectId/artwork/$resourceUid/edit",
		).useParams();
		const search = useSearch({
			from: "/editor/$projectId/artwork",
		});
		return (
			<EditorVisualEdit
				key={resourceUid}
				filter={search.filter ?? "all"}
				query={search.query ?? ""}
				resourceUid={resourceUid}
				type="artwork"
			/>
		);
	},
});
