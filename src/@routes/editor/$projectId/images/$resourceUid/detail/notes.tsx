import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ProjectNotes } from "~/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~/project-note/ui/useProjectNotes";

export const Route = createFileRoute("/editor/$projectId/images/$resourceUid/detail/notes")({
	component: () => {
		const { projectId, resourceUid } = getRouteApi(
			"/editor/$projectId/images/$resourceUid/detail/notes",
		).useParams();
		const collection = useProjectNotes(projectId);
		return (
			<ProjectNotes
				key={resourceUid}
				collection={collection}
				notes={collection.notes.filter((note) => note.resourceUids.includes(resourceUid))}
				requiredCurrentResourceUid={resourceUid}
				defaultResourceUids={[
					resourceUid,
				]}
				defaultItemUids={[]}
				resourceType="image"
			/>
		);
	},
});
