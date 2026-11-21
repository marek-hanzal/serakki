import { readSpaceSectionFn } from "~studio/space-authoring/fn/readSpaceSectionFn";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useParams } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { SpaceForm } from "~studio/space-authoring/ui/SpaceForm";

const route = getRouteApi("/_app/studio/$projectId/spaces/$spaceUid/form");

export const SpaceFormRoute = createClientOnlyFn(() => {
	const { spaceUid } = route.useParams();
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
			section={readSpaceSectionFn(params.sectionId)}
		/>
	);
});
