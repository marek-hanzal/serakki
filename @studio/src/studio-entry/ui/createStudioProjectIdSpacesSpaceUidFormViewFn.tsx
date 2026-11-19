import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { match } from "ts-pattern";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useParams } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { SpaceForm } from "~studio/space-authoring/ui/SpaceForm";

export const createStudioProjectIdSpacesSpaceUidFormViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/spaces/$spaceUid/form"
			| "/studio-demo/studio/$projectId/spaces/$spaceUid/form"
		>,
	) => {
		return {
			component: () => {
				const { spaceUid } = getRouteApi(routeId).useParams();
				const params = useParams({
					strict: false,
				});
				const project = useStudioProject();
				const space = project.config.spaces?.find((entry) => entry.uid === spaceUid);
				const seed = useStudioRetainedSource(
					JSON.stringify([
						project.projectId,
						"space",
						spaceUid,
					]),
					space,
				);
				if (seed === undefined) return <p>Space not found.</p>;
				return (
					<SpaceForm
						key={spaceUid}
						space={seed}
						section={match(params.sectionId)
							.with("board", () => "board" as const)
							.with("atmosphere", () => "atmosphere" as const)
							.otherwise(() => "general" as const)}
					/>
				);
			},
		};
	},
);
