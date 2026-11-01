import { match } from "ts-pattern";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useParams } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { SpaceForm } from "~/space-authoring/ui/SpaceForm";

export const StudioProjectIdSpacesNewView = {
	component: createClientOnlyFn(() => {
		const project = useStudioProject();
		const params = useParams({
			strict: false,
		});
		return (
			<SpaceForm
				key={project.projectId}
				section={match(params.sectionId)
					.with("board", () => "board" as const)
					.with("atmosphere", () => "atmosphere" as const)
					.with(
						"lines",
						"rulesets",
						"conditions",
						"reactions",
						"interval",
						"lifetime",
						(section) => section,
					)
					.otherwise(() => "general" as const)}
			/>
		);
	}),
};
