import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import type { useProjectIdentityRenameController } from "~studio/project-authoring/ui/useProjectIdentityRenameController";
import { ProjectIdDialogForm } from "~studio/project-authoring/ui/ProjectIdDialogForm";

export const ProjectIdentityRenameDialog = ({
	controller,
	project,
}: {
	readonly controller: useProjectIdentityRenameController.Output;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	return (
		<ProjectIdDialogForm
			error={controller.error}
			initialProjectId={project.projectId}
			mode="rename"
			onCancelFn={controller.cancelFn}
			onSubmitFn={(projectId) => void controller.renameFn(projectId)}
			pending={controller.pending}
			unchangedProjectId={project.projectId}
		/>
	);
};
