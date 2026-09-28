import { createFileRoute } from "@tanstack/react-router";

import { EditorImageUsage } from "~/image-authoring/ui/EditorImageUsage";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail/usage")({
	component: () => {
		const { resourceUid } = Route.useParams();
		return <EditorImageUsage resourceUid={resourceUid} />;
	},
});
