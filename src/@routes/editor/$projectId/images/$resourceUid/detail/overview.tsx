import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { EditorImageOverview } from "~/image-authoring/ui/EditorImageOverview";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail/overview")({
	component: () => {
		const { resourceUid } = getRouteApi(
			"/editor/$projectId/images/$resourceUid/detail/overview",
		).useParams();
		return <EditorImageOverview resourceUid={resourceUid} />;
	},
});
