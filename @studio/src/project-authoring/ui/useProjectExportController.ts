import { RegistryContext } from "@effect/atom-react";
import { use } from "react";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useDirectorySaveController } from "~studio/browser/ui/useDirectorySaveController";
import { exportStudioProjectFx } from "~studio/project-authoring/fx/exportStudioProjectFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

export namespace useProjectExportController {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}
}

/** Pins source Export to its mounted canonical project while the shared saver owns its lifecycle. */
export const useProjectExportController = ({
	project,
}: useProjectExportController.Props): useDirectorySaveController.Output => {
	const registry = use(RegistryContext);
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: "export",
	});
	const isCurrentFn = () => registry.get(StudioProjectAtom(project.projectId)) === project;
	return useDirectorySaveController({
		identity: project,
		canStartFn: () => canActFn() && isCurrentFn(),
		failureMessage: "Couldn’t save your project. Try again.",
		saveFx: (request) =>
			exportStudioProjectFx({
				...request,
				project,
				isCurrentFn,
			}),
	});
};
