import { match } from "ts-pattern";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useParams } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { SpaceForm } from "~studio/space-authoring/ui/SpaceForm";

export const StudioProjectIdSpacesNewView = {
	component: createClientOnlyFn(({ newUid }: { readonly newUid: number }) => {
		const project = useStudioProject();
		const params = useParams({
			strict: false,
		});
		return (
			<SpaceForm
				newUid={newUid}
				key={project.projectId}
				section={match(params.sectionId)
					.with("board", () => "board" as const)
					.with("atmosphere", () => "atmosphere" as const)
					.otherwise(() => "general" as const)}
			/>
		);
	}),
};
