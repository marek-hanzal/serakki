import { createFileRoute, getRouteApi, useSearch } from "@tanstack/react-router";

import { EditorVisualEdit } from "~/resource-authoring/ui/EditorVisualEdit";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/edit")({
	component: () => {
		const { resourceUid } = getRouteApi(
			"/editor/$projectId/images/$resourceUid/edit",
		).useParams();
		const search = useSearch({
			from: "/editor/$projectId/images",
		});
		return (
			<EditorVisualEdit
				key={resourceUid}
				filter={search.filter ?? "all"}
				query={search.query ?? ""}
				resourceUid={resourceUid}
				type="image"
			/>
		);
	},
});
