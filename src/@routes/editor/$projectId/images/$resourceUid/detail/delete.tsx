import { createFileRoute, useSearch } from "@tanstack/react-router";

import { EditorImageDeleteSection } from "~/image-authoring/ui/EditorImageDeleteSection";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail/delete")({
	component: () => {
		const { resourceUid } = Route.useParams();
		const search = useSearch({
			from: "/editor/$projectId/images",
		});
		return (
			<EditorImageDeleteSection
				filter={search.filter ?? "all"}
				query={search.query ?? ""}
				resourceUid={resourceUid}
			/>
		);
	},
});
