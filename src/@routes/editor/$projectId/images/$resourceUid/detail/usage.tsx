import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { EditorImageUsage } from "~/image-authoring/ui/EditorImageUsage";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail/usage")({
	component: () => {
		const { resourceUid } = getRouteApi(
			"/editor/$projectId/images/$resourceUid/detail/usage",
		).useParams();
		return <EditorImageUsage resourceUid={resourceUid} />;
	},
});
