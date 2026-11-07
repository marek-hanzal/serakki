import { match } from "ts-pattern";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useParams } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { SpaceForm } from "~/space-authoring/ui/SpaceForm";

export const createStudioProjectIdSpacesSpaceUidFormViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/spaces/$spaceUid/form"
			| "/my/studio/$projectId/spaces/$spaceUid/form"
			| "/studio-demo/studio/$projectId/spaces/$spaceUid/form",
	) => {
		return {
			component: () => {
				const { spaceUid } = getRouteApi(routeId).useParams();
				const { outcomeSet, outcomeRoll, ...selection } = getRouteApi(routeId).useSearch();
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
						selection={{
							...selection,
							outcomeSetIndex: outcomeSet,
							outcomeRollIndex: outcomeRoll,
						}}
						section={match(params.sectionId)
							.with("board", () => "board" as const)
							.with("atmosphere", () => "atmosphere" as const)
							.with(
								"conditions",
								"reactions",
								"interval",
								"lifetime",
								(section) => section,
							)
							.otherwise(() => "general" as const)}
					/>
				);
			},
		};
	},
);
