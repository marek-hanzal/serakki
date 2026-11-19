import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { useStudioResourceDeleteController } from "~studio/resource-authoring/ui/useStudioResourceDeleteController";

export namespace useStudioImageDeleteController {
	export interface Props {
		readonly filter: ImageCatalogFilterSchema.Type;
		readonly query: string;
		readonly resourceUid: number;
	}
}

/** Image usage blocks deletion; successful departure retains the current catalog query. */
export const useStudioImageDeleteController = ({
	filter,
	query,
	resourceUid,
}: useStudioImageDeleteController.Props) => {
	const studioEntry = useStudioEntry();
	const project = useStudioProject();
	const router = useRouter();
	const blockers = useMemo(
		() =>
			readGameResourceUsagesFn(project.config).filter(
				(usage) => usage.resourceUid === resourceUid && usage.resourceType === "image",
			),
		[
			project.config,
			resourceUid,
		],
	);
	const buildReturnTargetFn = useCallback(
		() =>
			router.buildLocation({
				from: studioEntry,
				to: "./images",
				params: {
					projectId: project.projectId,
				},
				search: {
					filter,
					query,
				},
			}),
		[
			studioEntry,
			filter,
			router,
			project.projectId,
			query,
		],
	);
	const deletion = useStudioResourceDeleteController({
		project,
		type: "image",
		resourceUid,
		canDelete: blockers.length === 0,
		buildReturnTargetFn,
	});
	return {
		blockers,
		project,
		confirming: deletion.confirming,
		deleting: deletion.deleting,
		error: deletion.error,
		openFn: deletion.openFn,
		cancelFn: deletion.cancelFn,
		confirmFn: deletion.confirmFn,
	};
};
