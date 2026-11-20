import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { useStudioResourceDeleteController } from "~studio/resource-authoring/ui/useStudioResourceDeleteController";

export namespace useStudioArtworkDeleteController {
	export interface Props {
		readonly filter: ArtworkCollectionFilterSchema.Type;
		readonly query: string;
		readonly resourceUid: number;
	}

	export interface Output {
		readonly blockers: ReadonlyArray<readGameResourceUsagesFn.Usage>;
		readonly cancelFn: () => void;
		readonly confirmFn: () => Promise<void>;
		readonly confirming: boolean;
		readonly deleting: boolean;
		readonly error: unknown;
		readonly openFn: () => void;
		readonly project: ProjectPayloadSchema.Type;
	}
}

/** Artwork retains its usage policy and catalog search; the shared owner guards deletion. */
export const useStudioArtworkDeleteController = ({
	filter,
	query,
	resourceUid,
}: useStudioArtworkDeleteController.Props): useStudioArtworkDeleteController.Output => {
	const studioEntry = useStudioEntry();
	const project = useStudioProject();
	const router = useRouter();
	const blockers = useMemo(
		() =>
			readGameResourceUsagesFn(project.config).filter(
				(usage) => usage.resourceUid === resourceUid,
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
				to: "./artwork",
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
		type: "artwork",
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
