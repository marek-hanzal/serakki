import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorResourceDeleteController } from "~/resource-authoring/ui/useEditorResourceDeleteController";

export namespace useEditorAudioResourceDeleteController {
	export interface Props {
		readonly resourceUid: string;
		readonly type: "music" | "sfx";
	}
}

/** Audio deletion returns to its selected library before canonical publication removes the detail. */
export const useEditorAudioResourceDeleteController = ({
	resourceUid,
	type,
}: useEditorAudioResourceDeleteController.Props): useEditorResourceDeleteController.Output => {
	const studioEntry = useStudioEntry();
	const project = useEditorProject();
	const navigateFn = useNavigate();
	const onDeletedFn = useCallback(
		() =>
			navigateFn({
				from: studioEntry,
				to: type === "music" ? "./music" : "./sfx",
				params: {
					projectId: project.projectId,
				},
				replace: true,
			}),
		[
			studioEntry,
			navigateFn,
			type,
			project.projectId,
		],
	);
	return useEditorResourceDeleteController({
		projectId: project.projectId,
		expectedRevision: project.revision,
		resourceUid,
		canDelete: true,
		onDeletedFn,
	});
};
