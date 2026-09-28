import { createFileRoute } from "@tanstack/react-router";

import { EditorImageOverview } from "~/image-authoring/ui/EditorImageOverview";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail/overview")({
	component: () => {
		const { resourceUid } = Route.useParams();
		return <EditorImageOverview resourceUid={resourceUid} />;
	},
});
