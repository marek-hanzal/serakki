import { useMemo } from "react";
import { useRouter } from "@tanstack/react-router";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { readStudioResourceListTargetFn } from "~studio/resource-authoring/fn/readStudioResourceListTargetFn";
import { deleteStudioResourceFx } from "~studio/resource-authoring/fx/deleteStudioResourceFx";
import { useStudioDeleteConfirmation } from "~studio/authoring-shell/ui/useStudioDeleteConfirmation";

export namespace useStudioResourceDeleteController {
	export interface Props {
		readonly resourceUid: IdSchema.Type;
		readonly type: Exclude<ResourceTypeSchema.Type, "material">;
	}
	/** `force` is an Audio deletion that also removes its assignments. */
	export interface Output
		extends Omit<useStudioDeleteConfirmation.Output<"safe" | "force">, "openFn"> {
		/** Saved project uses of the resource UID, including wrongly typed references. */
		readonly usages: ReadonlyArray<readGameResourceUsagesFn.Usage>;
		readonly openFn: () => void;
	}
}

const readDeleteRouteFn = (
	type: useStudioResourceDeleteController.Props["type"],
	projectId: string,
	resourceUid: IdSchema.Type,
): useRouteVisit.Route => {
	switch (type) {
		case "artwork":
		case "image":
			return {
				path: "/studio/$projectId/visual/$visualType/$resourceUid/detail/$sectionId",
				params: {
					projectId,
					visualType: type,
					resourceUid,
					sectionId: "delete",
				},
			};
		case "music":
		case "sfx":
			return {
				path: "/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
				params: {
					projectId,
					audioType: type,
					resourceUid,
					sectionId: "delete",
				},
			};
		default:
			return type satisfies never;
	}
};

/**
 * Confirms one resource deletion; accepted persistence survives its detail's retired continuation.
 * Any use blocks an Artwork or Image deletion, while an Audio deletion also removes its assignments.
 */
export const useStudioResourceDeleteController = ({
	resourceUid,
	type,
}: useStudioResourceDeleteController.Props): useStudioResourceDeleteController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const usages = useMemo(
		() =>
			readGameResourceUsagesFn(project.config).filter(
				(usage) => usage.resourceUid === resourceUid,
			),
		[
			project.config,
			resourceUid,
		],
	);
	const ownsVisitFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route: readDeleteRouteFn(type, project.projectId, resourceUid),
	});
	const owner = useMemo(
		() => ({}),
		[
			project.projectId,
			resourceUid,
			type,
		],
	);
	const { returnFn } = useStudioReturnNavigation({
		owner,
		ownsSourceFn: ownsVisitFn,
	});
	const audio = type === "music" || type === "sfx";
	// A safe confirmation admitted no use; any use published since then refuses it.
	const confirmation = useStudioDeleteConfirmation<"safe" | "force">({
		ownsVisitFn,
		label: "resource",
		refusalFn: (confirming) =>
			confirming === "safe" && usages.length > 0
				? `Another change now uses this ${audio ? "audio" : type}. Cancel and review its uses.`
				: undefined,
		deleteFx: () =>
			deleteStudioResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid,
				onDeletedFn: () =>
					returnFn(
						router.buildLocation(
							readStudioResourceListTargetFn(type, project.projectId),
						),
						true,
					),
			}),
	});
	return {
		usages,
		confirming: confirmation.confirming,
		deleting: confirmation.deleting,
		error: confirmation.error,
		refusal: confirmation.refusal,
		// Any use refuses an Artwork or Image; an assigned Audio opens its force deletion.
		openFn: () => confirmation.openFn(audio && usages.length > 0 ? "force" : "safe"),
		cancelFn: confirmation.cancelFn,
		confirmFn: confirmation.confirmFn,
	};
};
