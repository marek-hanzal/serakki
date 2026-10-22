import { RegistryContext } from "@effect/atom-react";
import { use } from "react";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { useDirectorySaveController } from "~/browser/ui/useDirectorySaveController";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { exportStudioProjectFx } from "~/project-authoring/fx/exportStudioProjectFx";
import { useTranslator } from "~/translation/ui/useTranslator";

export namespace useProjectExportController {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
	}
	export interface Output {
		readonly state: useDirectorySaveController.State;
		readonly exportFn: () => void;
		readonly cancelFn: () => void;
		readonly closeFn: () => void;
	}
}

/** Pins source Export to its mounted canonical project while the shared saver owns its lifecycle. */
export const useProjectExportController = ({
	project,
}: useProjectExportController.Props): useProjectExportController.Output => {
	const registry = use(RegistryContext);
	const translator = useTranslator();
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: "export",
	});
	const isCurrentFn = () => registry.get(StudioProjectAtom(project.projectId)) === project;
	const saver = useDirectorySaveController({
		identity: project,
		canStartFn: () => canActFn() && isCurrentFn(),
		failureMessage: translator.textFn("Couldn’t save your project. Try again."),
		saveFx: (request) =>
			exportStudioProjectFx({
				...request,
				project,
				isCurrentFn,
			}),
	});
	return {
		state: saver.state,
		exportFn: saver.saveFn,
		cancelFn: saver.cancelFn,
		closeFn: saver.closeFn,
	};
};
