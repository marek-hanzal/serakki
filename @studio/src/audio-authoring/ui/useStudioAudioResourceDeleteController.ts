import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioResourceDeleteController } from "~studio/resource-authoring/ui/useStudioResourceDeleteController";

export namespace useStudioAudioResourceDeleteController {
	export interface Props {
		readonly resourceUid: number;
		readonly type: "music" | "sfx";
	}
}

/** Audio deletion returns to its selected library before canonical publication removes the detail. */
export const useStudioAudioResourceDeleteController = ({
	resourceUid,
	type,
}: useStudioAudioResourceDeleteController.Props): useStudioResourceDeleteController.Output => {
	const studioEntry = useStudioEntry();
	const project = useStudioProject();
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
	return useStudioResourceDeleteController({
		project,
		type,
		resourceUid,
		canDelete: true,
		buildReturnTargetFn,
	});
};
