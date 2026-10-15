import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import { useEditorResourceDeleteController } from "~/resource-authoring/ui/useEditorResourceDeleteController";

export namespace useEditorImageDeleteController {
	export interface Props {
		readonly filter: ImageCatalogFilterSchema.Type;
		readonly query: string;
		readonly resourceUid: string;
	}
}

/** Image usage blocks deletion; successful departure retains the current catalog query. */
export const useEditorImageDeleteController = ({
	filter,
	query,
	resourceUid,
}: useEditorImageDeleteController.Props) => {
	const studioEntry = useStudioEntry();
	const project = useEditorProject();
	const navigateFn = useNavigate();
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
	const onDeletedFn = useCallback(
		() =>
			navigateFn({
				from: studioEntry,
				to: "./images",
				params: {
					projectId: project.projectId,
				},
				search: {
					filter,
					query,
				},
				replace: true,
			}),
		[
			studioEntry,
			filter,
			navigateFn,
			project.projectId,
			query,
		],
	);
	const deletion = useEditorResourceDeleteController({
		projectId: project.projectId,
		expectedRevision: project.revision,
		resourceUid,
		canDelete: blockers.length === 0,
		onDeletedFn,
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
