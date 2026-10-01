import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { EditorArtworkOverview } from "~/artwork-authoring/ui/EditorArtworkOverview";

export const Route = createFileRoute("/editor/$projectId/artwork/$resourceUid/detail/overview")({
	component: () => {
		const { resourceUid } = getRouteApi(
			"/editor/$projectId/artwork/$resourceUid/detail/overview",
		).useParams();
		return <EditorArtworkOverview resourceUid={resourceUid} />;
	},
});
