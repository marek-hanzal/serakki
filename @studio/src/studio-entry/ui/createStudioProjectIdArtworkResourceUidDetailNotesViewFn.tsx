import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { ProjectNotes } from "~studio/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";

export const createStudioProjectIdArtworkResourceUidDetailNotesViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/artwork/$resourceUid/detail/notes"
			| "/studio-demo/studio/$projectId/artwork/$resourceUid/detail/notes"
		>,
	) => {
		return {
			component: () => {
				const { projectId, resourceUid } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
				const collection = useProjectNotes(projectId);
				return (
					<ProjectNotes
						key={resourceUid}
						collection={collection}
						notes={collection.notes.filter((note) =>
							note.resourceUids.includes(resourceUid),
						)}
						requiredCurrentResourceUid={resourceUid}
						defaultResourceUids={[
							resourceUid,
						]}
						defaultItemUids={[]}
						artworkFilter={search.filter}
						artworkQuery={search.query}
					/>
				);
			},
		};
	},
);
