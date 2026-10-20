import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useRouter } from "@tanstack/react-router";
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
	const router = useRouter();
	const buildReturnTargetFn = useCallback(
		() =>
			router.buildLocation({
				from: studioEntry,
				to: type === "music" ? "./music" : "./sfx",
				params: {
					projectId: project.projectId,
				},
			}),
		[
			studioEntry,
			router,
			type,
			project.projectId,
		],
	);
	return useEditorResourceDeleteController({
		project,
		type,
		resourceUid,
		canDelete: true,
		buildReturnTargetFn,
	});
};
